import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { CheckCircle2, Clock3, Loader2, AlertCircle } from 'lucide-react';
import type { PlatformPublishProgress } from '@/hooks/usePublishProgress';

type PublishProgressModalProps = {
  open: boolean;
  adTitle: string;
  platformProgress: PlatformPublishProgress[];
  percentComplete: number;
  isRunning: boolean;
  loading?: boolean;
  onClose: () => void;
  onViewDetails: () => void;
};

const PLATFORM_LABELS: Record<string, string> = {
  google_ads: 'Google Ads',
  facebook_ads: 'Facebook Ads',
  instagram_ads: 'Instagram Ads',
  tiktok_ads: 'TikTok Ads',
  youtube_ads: 'YouTube Ads',
};

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not started',
  pending: 'Pending',
  publishing: 'Publishing',
  published: 'Published',
  failed: 'Failed',
  paused: 'Paused',
  expired: 'Expired',
};

const getStatusBadgeClass = (status: string) => {
  switch (status) {
    case 'published':
      return 'bg-emerald-100 text-emerald-800';
    case 'failed':
      return 'bg-red-100 text-red-800';
    case 'publishing':
    case 'pending':
      return 'bg-blue-100 text-blue-800';
    case 'paused':
      return 'bg-amber-100 text-amber-800';
    case 'expired':
      return 'bg-slate-100 text-slate-800';
    case 'not_started':
    default:
      return 'bg-slate-100 text-slate-700';
  }
};

const StatusIcon = ({ status }: { status: string }) => {
  if (status === 'published') return <CheckCircle2 className="h-4 w-4 text-emerald-600" />;
  if (status === 'failed') return <AlertCircle className="h-4 w-4 text-red-600" />;
  if (status === 'publishing' || status === 'pending') {
    return <Loader2 className="h-4 w-4 animate-spin text-blue-600" />;
  }
  return <Clock3 className="h-4 w-4 text-slate-500" />;
};

export const PublishProgressModal = ({
  open,
  adTitle,
  platformProgress,
  percentComplete,
  isRunning,
  loading = false,
  onClose,
  onViewDetails,
}: PublishProgressModalProps) => {
  const completedCount = platformProgress.filter((entry) =>
    ['published', 'failed', 'paused', 'expired'].includes(entry.status)
  ).length;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (!nextOpen && !isRunning ? onClose() : null)}>
      <DialogContent className="max-w-lg" onEscapeKeyDown={(event) => isRunning && event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{isRunning ? 'Publishing in progress' : 'Publishing complete'}</DialogTitle>
          <DialogDescription>
            {adTitle}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percentComplete}
            aria-live="polite"
            className="space-y-2"
          >
            <div className="flex items-center justify-between text-sm">
              <span>{isRunning ? 'Publishing to selected platforms' : 'Publish run finished'}</span>
              <span>{completedCount}/{platformProgress.length}</span>
            </div>
            <Progress value={percentComplete} className="h-2" />
          </div>

          <div className="max-h-64 space-y-2 overflow-y-auto rounded-md border p-3">
            {platformProgress.map((entry) => (
              <div key={entry.platform} className="flex items-start justify-between gap-2 rounded border p-2">
                <div className="flex min-w-0 items-center gap-2">
                  <StatusIcon status={entry.status} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {PLATFORM_LABELS[entry.platform] ?? entry.platform}
                    </p>
                    {entry.publication?.error_message && (
                      <p className="truncate text-xs text-red-700">{entry.publication.error_message}</p>
                    )}
                  </div>
                </div>
                <Badge className={getStatusBadgeClass(entry.status)}>
                  {STATUS_LABELS[entry.status] ?? entry.status}
                </Badge>
              </div>
            ))}
            {platformProgress.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {loading ? 'Loading publish status...' : 'No platforms selected.'}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            {!isRunning && (
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            )}
            <Button onClick={onViewDetails} disabled={isRunning}>
              View Publish Details
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
