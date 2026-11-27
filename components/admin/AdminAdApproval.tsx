import Image from 'next/image';
import { checkAgeSafety } from '@/utils/ageSafety';
import React, { useState, useEffect, useCallback } from 'react';
import { Link } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { RejectAdDialog } from '@/components/admin/RejectAdDialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import {
  Target,
  Clock,
  CheckCircle,
  Eye,
  ArrowRight,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  AlertTriangle,
} from 'lucide-react';

interface PendingAd {
  id: string;
  title: string;
  description: string;
  user_id: string;
  status: string;
  created_at: string;
  image_url?: string;
  cta_url?: string | null;
  category_id?: string;
  compliance_flags?: unknown;
}

/**
 * compliance_flags is set by openai-campaign-agent's deterministic checks
 * (see supabase/functions/_shared/ad-copy-checks.ts). It's stored as plain
 * JSON, so we read it defensively here rather than trusting its shape —
 * an older ad, or one created before this existed, may have an empty {}.
 */
interface ComplianceSummary {
  checked: boolean;
  passed: boolean;
  issueLabels: string[];
}

const summarizeComplianceFlags = (value: unknown): ComplianceSummary => {
  if (!value || typeof value !== 'object') {
    return { checked: false, passed: true, issueLabels: [] };
  }
  const flags = value as {
    passed?: unknown;
    claimIssues?: unknown;
    lengthIssues?: unknown;
  };
  const claimIssues = Array.isArray(flags.claimIssues) ? flags.claimIssues : [];
  const lengthIssues = Array.isArray(flags.lengthIssues) ? flags.lengthIssues : [];
  const issueLabels: string[] = [
    ...claimIssues.map((issue) =>
      typeof issue === 'object' && issue && 'label' in issue
        ? `${(issue as { field?: string }).field ?? 'text'}: ${
            (issue as { label?: string }).label ?? 'flagged wording'
          }`
        : 'flagged wording',
    ),
    ...lengthIssues.map((issue) =>
      typeof issue === 'object' && issue && 'field' in issue
        ? `${(issue as { field?: string }).field ?? 'text'} is too long (limit ${
            (issue as { limit?: number }).limit ?? '?'
          } characters)`
        : 'text is too long',
    ),
  ];
  const checked = claimIssues.length > 0 ||
    lengthIssues.length > 0 ||
    typeof flags.passed === 'boolean';
  return {
    checked,
    passed: issueLabels.length === 0,
    issueLabels,
  };
};

/**
 * compliance_flags.pipeline is the planning / strategy / quality-review
 * record written by openai-campaign-agent (see
 * supabase/functions/_shared/campaign-pipeline.ts). Informational only for
 * the reviewer: it never changes what can be approved. Read defensively,
 * older ads simply don't have it.
 */
interface PipelineSummary {
  score: number | null;
  revised: boolean;
  websiteNote: string | null;
  factsToConfirm: string[];
  appliedPrinciples: string[];
}

const summarizePipeline = (value: unknown): PipelineSummary | null => {
  if (!value || typeof value !== 'object') return null;
  const pipeline = (value as { pipeline?: unknown }).pipeline;
  if (!pipeline || typeof pipeline !== 'object') return null;
  const p = pipeline as {
    website?: { inspection_status?: unknown; url?: unknown } | null;
    plan?: { assumptions_to_verify?: unknown } | null;
    strategy?: { applied_evidence?: unknown } | null;
    evaluation?: { overall_heuristic_score?: unknown; revised?: unknown } | null;
  };
  const strings = (list: unknown): string[] =>
    Array.isArray(list)
      ? list.filter((entry): entry is string => typeof entry === 'string')
      : [];
  const applied = Array.isArray(p.strategy?.applied_evidence)
    ? (p.strategy?.applied_evidence as unknown[])
        .map((entry) =>
          entry && typeof entry === 'object' &&
          typeof (entry as { principle?: unknown }).principle === 'string'
            ? ((entry as { principle: string }).principle)
            : '',
        )
        .filter(Boolean)
    : [];
  const status = p.website?.inspection_status;
  const websiteNote = !p.website
    ? null
    : status === 'success'
      ? 'Website was read successfully'
      : status === 'limited'
        ? 'Website could only be partly read'
        : 'Website could not be read, copy is based only on what the client wrote';
  const score = p.evaluation?.overall_heuristic_score;
  return {
    score: typeof score === 'number' ? score : null,
    revised: p.evaluation?.revised === true,
    websiteNote,
    factsToConfirm: strings(p.plan?.assumptions_to_verify).slice(0, 5),
    appliedPrinciples: applied.slice(0, 5),
  };
};

interface AdApprovalProps {
  onAdApproved?: () => void;
}

const extractMessage = (value: unknown): string | undefined => {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'message' in value) {
    const possible = (value as { message?: unknown }).message;
    return typeof possible === 'string' ? possible : undefined;
  }
  return undefined;
};

export function AdminAdApproval({ onAdApproved }: AdApprovalProps) {
  const { session } = useAuth();
  const [pendingAds, setPendingAds] = useState<PendingAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectDialogAd, setRejectDialogAd] = useState<PendingAd | null>(null);
  const { toast } = useToast();

  const fetchPendingAds = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('ads')
        .select(
          `
          id,
          title,
          description,
          user_id,
          status,
          created_at,
          image_url,
          cta_url,
          category_id,
          compliance_flags
        `,
        )
        .eq('status', 'pending_approval')
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      setPendingAds(data || []);
    } catch (error: unknown) {
      console.error('Error fetching pending ads:', error as Error);
      toast({
        title: 'Error',
        description: 'Failed to fetch pending ads',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, toast]);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    fetchPendingAds();

    // Real-time subscription for ad status changes
    const channel = supabase
      .channel('admin-ads')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ads',
          filter: 'status=eq.pending_approval',
        },
        fetchPendingAds,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, fetchPendingAds]);

  const markAgeReviewed = async (adId: string) => {
    if (!session?.access_token) return;
    try {
      setActionLoading(adId);
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: { action: 'mark_age_reviewed', ad_id: adId },
      });
      if (error || data?.error) throw new Error('failed');
      toast({ title: 'Saved', description: 'This ad is marked as reviewed.' });
      await fetchPendingAds();
    } catch {
      toast({
        title: 'Error',
        description: 'Could not save the review. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleAdAction = async (
    adId: string,
    action: 'approve' | 'reject',
    rejectionReason?: string,
  ) => {
    if (!session?.access_token) return;
    try {
      setActionLoading(adId);

      const newStatus = action === 'approve' ? 'approved' : 'rejected';
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: {
          action: 'update_status',
          ad_id: adId,
          status: newStatus,
          rejection_reason: action === 'reject' ? (rejectionReason ?? null) : null,
        },
      });

      if (data?.error === 'user_ad_limit_reached') {
        toast({
          title: 'Ad Limit Reached',
          description: 'User has reached the ad limit for their current plan',
          variant: 'destructive',
        });
        return;
      }

      if (error || data?.error) {
        const message =
          extractMessage(data?.error) ||
          extractMessage(error) ||
          `Failed to ${action} ad`;
        toast({
          title: 'Error',
          description: message || `Failed to ${action} ad`,
          variant: 'destructive',
        });
        return;
      }

      const warnings: string[] = [];
      if (data?.publishError) {
        warnings.push(
          extractMessage(data.publishError) ?? 'Automatic publishing failed',
        );
      }
      if (data?.emailError) {
        warnings.push(
          extractMessage(data.emailError) ??
            (action === 'approve'
              ? 'Approval email could not be sent'
              : 'Rejection email could not be sent'),
        );
      }

      // Remove the ad from pending list
      setPendingAds((prev) => prev.filter((ad) => ad.id !== adId));

      if (warnings.length > 0) {
        toast({
          title: action === 'approve'
            ? 'Ad approved with warnings'
            : 'Ad rejected with warnings',
          description: warnings.join(' • '),
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'Success',
          description: `Ad ${action === 'approve' ? 'approved' : 'rejected'} successfully`,
          variant: 'default',
        });
      }

      onAdApproved?.();
    } catch (error: unknown) {
      console.error(`Error ${action}ing ad:`, error as Error);
      toast({
        title: 'Error',
        description: `Failed to ${action} ad`,
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const openRejectDialog = (ad: PendingAd) => {
    setRejectDialogAd(ad);
  };

  const submitRejectDialog = (reason: string) => {
    if (!rejectDialogAd) return;
    const adId = rejectDialogAd.id;
    setRejectDialogAd(null);
    void handleAdAction(adId, 'reject', reason);
  };

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));

    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;
    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays}d ago`;
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5" />
            Pending Ad Approvals
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="border rounded-lg p-4">
                <div className="h-4 bg-muted rounded w-3/4 mb-2" />
                <div className="h-3 bg-muted rounded w-1/2 mb-3" />
                <div className="flex gap-2">
                  <div className="h-8 bg-muted rounded w-20" />
                  <div className="h-8 bg-muted rounded w-20" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5" />
          Pending Ad Approvals
          {pendingAds.length > 0 && (
            <Badge variant="secondary" className="ml-2">
              {pendingAds.length}
            </Badge>
          )}
        </CardTitle>
        <Link to="/admin/ads">
          <Button variant="ghost" size="sm">
            View All <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </Link>
      </CardHeader>
      <CardContent>
        {pendingAds.length === 0 ? (
          <div className="text-center py-8">
            <CheckCircle className="h-12 w-12 text-success mx-auto mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">All caught up!</h3>
            <p className="text-muted-foreground">No ads pending approval at the moment.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingAds.map((ad) => {
              const compliance = summarizeComplianceFlags(ad.compliance_flags);
              const pipeline = summarizePipeline(ad.compliance_flags);
              const flags =
                ad.compliance_flags && typeof ad.compliance_flags === 'object'
                  ? (ad.compliance_flags as Record<string, unknown>)
                  : {};
              const ageReviewed = flags.age_restricted_reviewed === true;
              const ageCheck = checkAgeSafety({
                title: ad.title,
                description: ad.description,
                reviewed: ageReviewed,
              });
              const needsAgeReview = ageCheck.matchedTerms.length > 0 && !ageReviewed;
              return (
              <div key={ad.id} className="border rounded-lg p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <h4 className="font-medium text-foreground mb-1">{ad.title}</h4>
                    <p className="text-sm text-muted-foreground mb-2 line-clamp-2">
                      {ad.description}
                    </p>
                    {needsAgeReview && (
                      <div className="mb-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                        <p>
                          This ad looks like it is about {ageCheck.matchedTerms.join(' / ')}. Ad
                          platforms restrict these ads, so it will not be published until you
                          confirm you have checked it.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="mt-2"
                          disabled={actionLoading === ad.id}
                          onClick={() => void markAgeReviewed(ad.id)}
                        >
                          I have reviewed this ad
                        </Button>
                      </div>
                    )}
                    {ageReviewed && (
                      <p className="mb-2 text-xs text-muted-foreground">
                        Age-restricted check: reviewed by a person.
                      </p>
                    )}
                    {ad.cta_url && (
                      <p className="text-xs text-muted-foreground mb-2 break-all">
                        Website link: {ad.cta_url}
                        <span className="block">
                          When published, a small label (utm_source=adverteese) is added so the
                          business can see these visitors in their own website statistics.
                        </span>
                      </p>
                    )}
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatTimeAgo(ad.created_at)}
                      </div>
                      <Badge variant="outline" className="flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" />
                        Pending Review
                      </Badge>
                      {compliance.checked && (
                        compliance.passed ? (
                          <Badge
                            variant="outline"
                            className="flex items-center gap-1 text-success border-success"
                          >
                            <CheckCircle className="h-3 w-3" />
                            Automatic checks: clean
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="flex items-center gap-1 text-destructive border-destructive"
                          >
                            <AlertTriangle className="h-3 w-3" />
                            {compliance.issueLabels.length} issue
                            {compliance.issueLabels.length === 1 ? '' : 's'} flagged
                          </Badge>
                        )
                      )}
                    </div>
                    {!compliance.passed && compliance.issueLabels.length > 0 && (
                      <ul className="mt-2 list-disc list-inside text-xs text-destructive space-y-0.5">
                        {compliance.issueLabels.map((label, index) => (
                          <li key={index}>{label}</li>
                        ))}
                      </ul>
                    )}
                    {pipeline && (
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-2">
                          {pipeline.score !== null && (
                            <Badge variant="outline">
                              Quality score: {pipeline.score}/5
                              {pipeline.revised ? ' (auto-corrected once)' : ''}
                            </Badge>
                          )}
                          {pipeline.websiteNote && <span>{pipeline.websiteNote}</span>}
                        </div>
                        {pipeline.factsToConfirm.length > 0 && (
                          <div>
                            <span className="font-medium text-foreground">
                              Facts to confirm with the client:
                            </span>
                            <ul className="list-disc list-inside">
                              {pipeline.factsToConfirm.map((fact, index) => (
                                <li key={index}>{fact}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {pipeline.appliedPrinciples.length > 0 && (
                          <div>
                            Advertising principles applied:{' '}
                            {pipeline.appliedPrinciples.join(', ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  {ad.image_url && (
                    <div className="ml-4">
                      <Image unoptimized width={1200} height={800}
                        src={ad.image_url}
                        alt={ad.title}
                        className="w-16 h-16 object-cover rounded border"
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => handleAdAction(ad.id, 'approve')}
                    disabled={actionLoading === ad.id}
                    className="flex items-center gap-1"
                  >
                    <ThumbsUp className="h-3 w-3" />
                    Approve
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openRejectDialog(ad)}
                    disabled={actionLoading === ad.id}
                    className="flex items-center gap-1"
                  >
                    <ThumbsDown className="h-3 w-3" />
                    Reject
                  </Button>

                  <Link to={`/ads/${ad.id}`}>
                    <Button size="sm" variant="ghost" className="flex items-center gap-1">
                      <Eye className="h-3 w-3" />
                      Preview
                    </Button>
                  </Link>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
    <RejectAdDialog
      open={rejectDialogAd !== null}
      complianceFlags={rejectDialogAd?.compliance_flags}
      onOpenChange={(open) => !open && setRejectDialogAd(null)}
      onConfirm={submitRejectDialog}
    />
    </>
  );
}


