'use client';

import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import type { Database } from '@/integrations/supabase/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormDescription,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Plus, Edit2, Trash2, Save, X, DollarSign, Users, Zap, Settings, Download, CheckCircle, XCircle, Copy } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { AI_CREDIT_COSTS } from '@/hooks/useAICredits';
import { usePlatformAvailability } from '@/hooks/usePlatformAvailability';
import type { AppAdminAdminOnlySubscriptionPlansPagePlanFormData as PlanFormData, AppAdminAdminOnlySubscriptionPlansPageSubscriptionPlan as SubscriptionPlan } from '@/types/pages/admin-only';


export const planFormSchema = z
  .object({
    name: z.string().min(1, 'Name is required'),
    description: z.string().optional(),
    tier: z.enum(['free', 'basic', 'premium', 'enterprise']),
    price: z.number().min(0, 'Price must be non-negative'),
    price_yearly: z.number().min(0, 'Yearly price must be zero or more').default(0),
    price_gbp: z.number().min(0).nullable().default(null),
    price_yearly_gbp: z.number().min(0).nullable().default(null),
    supports_yearly: z.boolean().default(true),
    currency: z.string().default('USD'),
    ad_limit: z.number().min(-1, 'Ad limit cannot be less than -1'),
    max_platforms: z.number().min(-1, 'Platform count cannot be less than -1'),
    ai_generation_credits: z.number().min(0, 'Credits must be zero or more').default(0),
    ai_generation_credits_yearly: z
      .number()
      .min(0, 'Yearly credits must be zero or more')
      .default(0),
    ai_credit_cycle: z.enum(['monthly', 'yearly']).default('monthly'),
    ai_generation_enabled: z.boolean().default(false),
    advanced_features_enabled: z.boolean().default(false),
    is_active: z.boolean().default(true),
    allowed_platforms: z.array(
      z.enum(['google_ads', 'facebook_ads', 'instagram_ads', 'tiktok_ads', 'youtube_ads']),
    ),
    features: z.array(z.string()),
  })
  .superRefine((data, ctx) => {
    if (data.tier === 'free' || !data.supports_yearly) {
      return;
    }

    if (!(data.price_yearly > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Yearly price is required for paid plans',
        path: ['price_yearly'],
      });
    }

    if (data.ai_generation_enabled && !(data.ai_generation_credits_yearly > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Yearly AI credits are required for paid plans',
        path: ['ai_generation_credits_yearly'],
      });
    }
  });

const META_PRIMARY_PLATFORM = 'facebook_ads' as const;
const META_LINKED_PLATFORMS = [] as const;

const resolveMetaTargets = (platform: string) =>
  platform === META_PRIMARY_PLATFORM || META_LINKED_PLATFORMS.includes(platform as typeof META_LINKED_PLATFORMS[number])
    ? [META_PRIMARY_PLATFORM, ...META_LINKED_PLATFORMS]
    : [platform];

const enforceFreePlanPlatformLimits = (plan: SubscriptionPlan): SubscriptionPlan => {
  if (plan.tier === 'free') {
    return {
      ...plan,
      max_platforms: 0,
      allowed_platforms: [],
      max_duration_days: 0,
      ai_credit_cycle: 'monthly',
    };
  }
  return plan;
};

const normalizeMetaPlatforms = (
  platforms: Database['public']['Enums']['publishing_platform'][],
): Database['public']['Enums']['publishing_platform'][] => {
  const set = new Set(platforms);
  const hasMeta =
    set.has(META_PRIMARY_PLATFORM) ||
    META_LINKED_PLATFORMS.some((platform) => set.has(platform as Database['public']['Enums']['publishing_platform']));

  if (hasMeta) {
    set.add(META_PRIMARY_PLATFORM);
    META_LINKED_PLATFORMS.forEach((platform) =>
      set.add(platform as Database['public']['Enums']['publishing_platform']),
    );
  } else {
    META_LINKED_PLATFORMS.forEach((platform) =>
      set.delete(platform as Database['public']['Enums']['publishing_platform']),
    );
  }

  return Array.from(set);
};

const collapseMetaPlatformsForDisplay = (
  platforms: Database['public']['Enums']['publishing_platform'][],
): Database['public']['Enums']['publishing_platform'][] => {
  const normalized = normalizeMetaPlatforms(platforms);
  const set = new Set(normalized);

  if (set.has(META_PRIMARY_PLATFORM)) {
    META_LINKED_PLATFORMS.forEach((platform) =>
      set.delete(platform as Database['public']['Enums']['publishing_platform']),
    );
  }

  return Array.from(set);
};

const PLATFORM_LABEL_MAP: Record<string, string> = {
  google_ads: 'Google Ads',
  facebook_ads: 'Facebook Ads',
  instagram_ads: 'Instagram Ads',
  tiktok_ads: 'TikTok Ads',
  youtube_ads: 'YouTube Ads',
};

const AVAILABLE_PLATFORMS = [
  { id: 'google_ads' as const, label: 'Google Ads' },
  { id: 'facebook_ads' as const, label: 'Facebook Ads' },
  { id: 'instagram_ads' as const, label: 'Instagram Ads' },
  { id: 'tiktok_ads' as const, label: 'TikTok Ads' },
  { id: 'youtube_ads' as const, label: 'YouTube Ads' },
] satisfies Array<{
  id: Database['public']['Enums']['publishing_platform'];
  label: string;
}>;

export const defaultFeatures = [
  'Basic ad creation',
  'Campaign management',
  'Performance analytics',
  'Email support',
  'A/B testing',
  'Priority support',
];

export default function SubscriptionPlansManagement() {
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState<string | null>(null);
  const [selectedPlans, setSelectedPlans] = useState<string[]>([]);
  const [bulkAction, setBulkAction] = useState<'activate' | 'deactivate' | 'delete' | null>(null);
  const { enabledPlatforms: adminEnabledPlatforms } = usePlatformAvailability();
  const availablePlatforms = useMemo(
    () =>
      adminEnabledPlatforms.length
        ? AVAILABLE_PLATFORMS.filter((platform) => adminEnabledPlatforms.includes(platform.id))
        : AVAILABLE_PLATFORMS,
    [adminEnabledPlatforms],
  );

  const form = useForm<PlanFormData>({
    resolver: zodResolver(planFormSchema),
    defaultValues: {
      name: '',
      description: '',
      tier: 'free',
      price: 0,
      price_yearly: 0,
      price_gbp: null,
      price_yearly_gbp: null,
      supports_yearly: true,
      currency: 'USD',
      ad_limit: 0,
      max_platforms: 0,
      ai_generation_credits: 0,
      ai_generation_credits_yearly: 0,
      ai_credit_cycle: 'monthly',
      ai_generation_enabled: false,
      advanced_features_enabled: false,
      is_active: true,
      allowed_platforms: [],
      features: [],
    },
  });

  const selectedTier = form.watch('tier');
  const aiEnabled = form.watch('ai_generation_enabled');
  const supportsYearly = form.watch('supports_yearly');
  const monthlyPrice = form.watch('price');
  const monthlyCredits = form.watch('ai_generation_credits');

  useEffect(() => {
    if (!selectedTier) {
      return;
    }

    if (selectedTier === 'free') {
      form.setValue('price', 0);
      form.setValue('ad_limit', Math.max(form.getValues('ad_limit') ?? 0, 0));
      form.setValue('max_platforms', 0);
      form.setValue('allowed_platforms', []);
      form.setValue('ai_generation_enabled', false);
      form.setValue('ai_generation_credits', 0);
      form.setValue('ai_generation_credits_yearly', 0);
      form.setValue('ai_credit_cycle', 'monthly');
      form.setValue('supports_yearly', false);
      form.setValue('price_yearly', 0);
    } else {
      form.setValue('ad_limit', -1);
      form.setValue('max_platforms', -1);
      const currentAllowed = form.getValues('allowed_platforms') ?? [];
      const sanitizedAllowed = currentAllowed.filter((platform) =>
        availablePlatforms.some((option) => option.id === platform),
      );
      form.setValue(
        'allowed_platforms',
        (sanitizedAllowed.length > 0
          ? sanitizedAllowed
          : availablePlatforms.map(
              (platform) => platform.id as Database['public']['Enums']['publishing_platform'],
            )) as Database['public']['Enums']['publishing_platform'][],
      );
    }
  }, [selectedTier, form, availablePlatforms]);

  useEffect(() => {
    if (!supportsYearly || selectedTier === 'free') {
      return;
    }

    const currentYearlyPrice = form.getValues('price_yearly');
    const currentYearlyCredits = form.getValues('ai_generation_credits_yearly');

    if ((currentYearlyPrice ?? 0) <= 0 && (monthlyPrice ?? 0) > 0) {
      form.setValue('price_yearly', Number(((monthlyPrice ?? 0) * 12).toFixed(2)));
    }

    if ((currentYearlyCredits ?? 0) <= 0 && (monthlyCredits ?? 0) > 0) {
      form.setValue('ai_generation_credits_yearly', (monthlyCredits ?? 0) * 12);
    }
  }, [supportsYearly, selectedTier, form, monthlyPrice, monthlyCredits]);

  useEffect(() => {
    fetchPlans();
  }, []);

  const fetchPlans = async () => {
    try {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPlans((data || []).map(enforceFreePlanPlatformLimits));
    } catch (error: unknown) {
      console.error('Error fetching plans:', error as Error);
      toast.error('Failed to load subscription plans');
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async (data: PlanFormData) => {
    try {
      const isFreeTier = data.tier === 'free';
      const supportsYearlySelection = !isFreeTier && data.supports_yearly;
      const planData = {
        name: data.name,
        description: data.description || null,
        tier: data.tier as Database['public']['Enums']['plan_tier'],
        price: data.price,
        price_yearly: supportsYearlySelection ? data.price_yearly : null,
        // Pounds for UK customers. Empty means UK customers pay the dollar price like everyone else.
        price_gbp: isFreeTier ? null : data.price_gbp ?? null,
        price_yearly_gbp: supportsYearlySelection ? data.price_yearly_gbp ?? null : null,
        supports_yearly: supportsYearlySelection,
        currency: 'USD',
        ad_limit: isFreeTier ? data.ad_limit : -1,
        max_platforms: isFreeTier ? 0 : -1,
        max_duration_days: isFreeTier ? 0 : -1,
        ai_generation_credits: data.ai_generation_credits,
        ai_generation_credits_yearly: supportsYearlySelection
          ? data.ai_generation_credits_yearly
          : null,
        ai_credit_cycle: data.ai_credit_cycle,
        ai_generation_enabled: data.ai_generation_enabled,
        advanced_features_enabled: data.advanced_features_enabled,
        is_active: data.is_active,
        allowed_platforms: normalizeMetaPlatforms(
          (isFreeTier ? [] : data.allowed_platforms) as Database['public']['Enums']['publishing_platform'][],
        ),
        features: data.features.length > 0 ? data.features : null,
      };

      if (editingPlan) {
        const { error } = await supabase
          .from('subscription_plans')
          .update({
            ...planData,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingPlan.id);

        if (error) throw error;
        toast.success('Plan updated successfully');
      } else {
        const { error } = await supabase.from('subscription_plans').insert(planData);

        if (error) throw error;
        toast.success('Plan created successfully');
      }

      setShowCreateModal(false);
      setEditingPlan(null);
      form.reset();
      fetchPlans();
    } catch (error: unknown) {
      console.error('Error saving plan:', error as Error);
      toast.error('Failed to save plan');
    }
  };

  const deletePlan = async (id: string) => {
    try {
      const { error } = await supabase.from('subscription_plans').delete().eq('id', id);

      if (error) throw error;
      toast.success('Plan deleted successfully');
      setShowDeleteDialog(null);
      fetchPlans();
    } catch (error: unknown) {
      console.error('Error deleting plan:', error as Error);
      toast.error('Failed to delete plan');
    }
  };

  const togglePlanStatus = async (id: string, isActive: boolean) => {
    try {
      const { error } = await supabase
        .from('subscription_plans')
        .update({ is_active: !isActive })
        .eq('id', id);

      if (error) throw error;
      toast.success(`Plan ${!isActive ? 'activated' : 'deactivated'} successfully`);
      fetchPlans();
    } catch (error: unknown) {
      console.error('Error updating plan status:', error as Error);
      toast.error('Failed to update plan status');
    }
  };

  const duplicatePlan = async (plan: SubscriptionPlan) => {
    try {
      const duplicatedPlan = {
        name: `${plan.name} (Copy)`,
        description: plan.description,
        tier: plan.tier,
        price: plan.price,
        price_yearly: plan.tier === 'free' ? null : plan.price_yearly,
        supports_yearly: plan.tier === 'free' ? false : plan.supports_yearly,
        currency: 'USD',
        ad_limit: plan.tier === 'free' ? plan.ad_limit : -1,
        max_platforms: plan.tier === 'free' ? 0 : -1,
        max_duration_days: plan.tier === 'free' ? 0 : -1,
        ai_generation_credits: plan.ai_generation_credits,
        ai_generation_credits_yearly: plan.tier === 'free' ? null : plan.ai_generation_credits_yearly,
        ai_credit_cycle: plan.ai_credit_cycle,
        ai_generation_enabled: plan.ai_generation_enabled,
        advanced_features_enabled: plan.advanced_features_enabled,
        is_active: false,
        allowed_platforms: normalizeMetaPlatforms(plan.allowed_platforms ?? []),
        features: plan.features,
      };

      const { error } = await supabase.from('subscription_plans').insert(duplicatedPlan);

      if (error) throw error;
      toast.success('Plan duplicated successfully');
      fetchPlans();
    } catch (error: unknown) {
      console.error('Error duplicating plan:', error as Error);
      toast.error('Failed to duplicate plan');
    }
  };

  const exportPlansData = () => {
    const csvData = plans.map((plan) => ({
      Name: plan.name,
      Tier: plan.tier,
      Price_USD: plan.price,
      Price_Yearly_USD: plan.price_yearly ?? '',
      Billing_Currency: 'USD',
      Ad_Limit: plan.ad_limit,
      Max_Platforms: plan.max_platforms,
      AI_Credits: plan.ai_generation_credits,
      AI_Credits_Yearly: plan.ai_generation_credits_yearly ?? '',
      AI_Credit_Cycle: plan.ai_credit_cycle,
      AI_Enabled: plan.ai_generation_enabled,
      Advanced_Features: plan.advanced_features_enabled,
      Supports_Yearly: plan.supports_yearly ? 'Yes' : 'No',
      Status: plan.is_active ? 'Active' : 'Inactive',
      Allowed_Platforms: Array.isArray(plan.allowed_platforms)
        ? collapseMetaPlatformsForDisplay(
            plan.allowed_platforms as Database['public']['Enums']['publishing_platform'][],
          )
            .map(
              (platform) =>
                PLATFORM_LABEL_MAP[platform] ??
                platform.replace('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
            )
            .join(';')
        : '',
      Features: Array.isArray(plan.features) ? plan.features.join(';') : '',
    }));

    const headers = Object.keys(csvData[0] || {});
    const csvContent = [
      headers.join(','),
      ...csvData.map((row) =>
        headers.map((header) => `"${row[header as keyof typeof row]}"`).join(','),
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subscription-plans-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success('Plans data exported successfully');
  };

  const openEditModal = (plan: SubscriptionPlan) => {
    setEditingPlan(plan);
    form.reset({
      name: plan.name,
      description: plan.description ?? '',
      tier: plan.tier,
      price: plan.price,
      price_yearly:
        plan.tier === 'free'
          ? 0
          : plan.price_yearly ?? Number(((plan.price ?? 0) * 12).toFixed(2)),
      price_gbp: plan.tier === 'free' ? null : plan.price_gbp ?? null,
      price_yearly_gbp: plan.tier === 'free' ? null : plan.price_yearly_gbp ?? null,
      supports_yearly: plan.tier === 'free' ? false : plan.supports_yearly ?? true,
      currency: plan.currency ?? 'USD',
      ad_limit: plan.ad_limit ?? (plan.tier === 'free' ? 0 : -1),
      max_platforms: plan.max_platforms ?? (plan.tier === 'free' ? 0 : -1),
      ai_generation_credits: plan.ai_generation_credits ?? 0,
      ai_generation_credits_yearly:
        plan.tier === 'free'
          ? 0
          : plan.ai_generation_credits_yearly ?? (plan.ai_generation_credits ?? 0) * 12,
      ai_credit_cycle: (plan.ai_credit_cycle ?? 'monthly') as 'monthly' | 'yearly',

      ai_generation_enabled: plan.ai_generation_enabled,
      advanced_features_enabled: plan.advanced_features_enabled,
      is_active: plan.is_active,
      allowed_platforms: normalizeMetaPlatforms(plan.allowed_platforms ?? []),
      features: Array.isArray(plan.features) ? plan.features : [],
    });
    setShowCreateModal(true);
  };

  const openCreateModal = () => {
    setEditingPlan(null);
    form.reset();
    setShowCreateModal(true);
  };

  const handleBulkPlanSelection = (planId: string) => {
    setSelectedPlans((prev) =>
      prev.includes(planId) ? prev.filter((id) => id !== planId) : [...prev, planId],
    );
  };

  const handleSelectAllPlans = () => {
    if (selectedPlans.length === plans.length) {
      setSelectedPlans([]);
    } else {
      setSelectedPlans(plans.map((plan) => plan.id));
    }
  };

  const handleBulkAction = async () => {
    if (!bulkAction || selectedPlans.length === 0) return;

    try {
      if (bulkAction === 'delete') {
        const { error } = await supabase
          .from('subscription_plans')
          .delete()
          .in('id', selectedPlans);

        if (error) throw error;
        toast.success(`Deleted ${selectedPlans.length} plans`);
      } else {
        const isActive = bulkAction === 'activate';
        const { error } = await supabase
          .from('subscription_plans')
          .update({ is_active: isActive })
          .in('id', selectedPlans);

        if (error) throw error;
        toast.success(`${isActive ? 'Activated' : 'Deactivated'} ${selectedPlans.length} plans`);
      }

      setSelectedPlans([]);
      setBulkAction(null);
      fetchPlans();
    } catch (error: unknown) {
      console.error('Error performing bulk action:', error as Error);
      toast.error('Failed to perform bulk action');
    }
  };

  const getTierColor = (tier: string) => {
    switch (tier) {
      case 'free':
        return 'bg-secondary text-secondary-foreground';
      case 'basic':
        return 'bg-primary text-primary-foreground';
      case 'premium':
        return 'bg-accent text-accent-foreground';
      case 'enterprise':
        return 'bg-destructive text-destructive-foreground';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Subscription Plans Management">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Subscription Plans Management">
      <div className="space-y-6 pt-10 lg:pt-0">
          {/* Actions */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
            <Button className="w-full sm:w-auto" variant="outline" onClick={exportPlansData}>
              <Download className="w-4 h-4 mr-2" />
              Export Data
            </Button>
            <Button className="w-full sm:w-auto" onClick={openCreateModal}>
              <Plus className="w-4 h-4 mr-2" />
              Create Plan
            </Button>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Total Plans</p>
                    <p className="text-2xl font-bold">{plans.length}</p>
                  </div>
                  <Settings className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Active Plans</p>
                    <p className="text-2xl font-bold text-success">
                      {plans.filter((p) => p.is_active).length}
                    </p>
                  </div>
                  <Zap className="h-8 w-8 text-success" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">Price Range</p>
                    <p className="text-2xl font-bold">
                      ${plans.length > 0 ? Math.min(...plans.map((p) => p.price)) : 0} - $
                      {plans.length > 0 ? Math.max(...plans.map((p) => p.price)) : 0}
                    </p>
                  </div>
                  <DollarSign className="h-8 w-8 text-muted-foreground" />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">AI Enabled</p>
                    <p className="text-2xl font-bold text-primary">
                      {plans.filter((p) => p.ai_generation_enabled).length}
                    </p>
                  </div>
                  <Users className="h-8 w-8 text-primary" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Bulk Actions */}
          {selectedPlans.length > 0 && (
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="pt-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="font-medium">
                      {selectedPlans.length} plan
                      {selectedPlans.length !== 1 ? 's' : ''} selected
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Choose a bulk action to apply to selected plans
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setBulkAction('activate')}
                      className="flex w-full items-center gap-2 sm:w-auto"
                    >
                      <CheckCircle className="h-4 w-4" />
                      Activate
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setBulkAction('deactivate')}
                      className="flex w-full items-center gap-2 sm:w-auto"
                    >
                      <XCircle className="h-4 w-4" />
                      Deactivate
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setBulkAction('delete')}
                      className="flex w-full items-center gap-2 sm:w-auto"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Plans Table */}
          <Card>
            <CardHeader>
              <CardTitle>All Subscription Plans</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="hidden overflow-x-auto md:block">
                <Table className="min-w-[900px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">
                        <Checkbox
                          checked={selectedPlans.length === plans.length && plans.length > 0}
                          onCheckedChange={() => handleSelectAllPlans()}
                          aria-label="Select all plans"
                        />
                      </TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Tier</TableHead>
                      <TableHead>Pricing</TableHead>
                      <TableHead>Limits</TableHead>
                      <TableHead>Features</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plans.map((plan) => (
                      <TableRow key={plan.id}>
                        <TableCell>
                          <Checkbox
                            checked={selectedPlans.includes(plan.id)}
                            onCheckedChange={() => handleBulkPlanSelection(plan.id)}
                            aria-label={`Select ${plan.name}`}
                          />
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">{plan.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {plan.description || 'No description'}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={getTierColor(plan.tier)}>{plan.tier}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            <p className="font-medium">
                              {plan.price === 0 ? 'Free' : `$${plan.price} USD`}
                            </p>
                            <p className="text-xs text-muted-foreground">USD billing only</p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 text-sm">
                            <p>
                              {plan.tier === 'free'
                                ? `${plan.ad_limit ?? 0} ads`
                                : 'Unlimited ads'}
                            </p>
                            <p>
                              {plan.tier === 'free'
                                ? 'No external platform access'
                                : 'All Adverteese-supported platforms'}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            {plan.ai_generation_enabled && (
                              <Badge variant="secondary" className="mr-1 mb-1">
                                AI
                              </Badge>
                            )}
                            {plan.advanced_features_enabled && (
                              <Badge variant="secondary" className="mr-1 mb-1">
                                Advanced
                              </Badge>
                            )}
                            {Array.isArray(plan.features) && plan.features.length > 0 && (
                              <p className="text-xs text-muted-foreground">
                                {plan.features.length} custom features
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={plan.is_active}
                              onCheckedChange={() => togglePlanStatus(plan.id, plan.is_active)}
                            />
                            <span
                              className={plan.is_active ? 'text-success' : 'text-muted-foreground'}
                            >
                              {plan.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Button size="sm" variant="outline" onClick={() => openEditModal(plan)}>
                              <Edit2 className="w-4 h-4" />
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => duplicatePlan(plan)}>
                              <Copy className="w-4 h-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => setShowDeleteDialog(plan.id)}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="space-y-4 p-4 md:hidden">
                {plans.map((plan) => (
                  <div key={plan.id} className="space-y-3 rounded-lg border p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="font-semibold">{plan.name}</p>
                        <p className="text-sm text-muted-foreground">
                          {plan.description || 'No description'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedPlans.includes(plan.id)}
                          onCheckedChange={() => handleBulkPlanSelection(plan.id)}
                          aria-label={`Select ${plan.name}`}
                        />
                        <Badge className={getTierColor(plan.tier)}>{plan.tier}</Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                      <div className="space-y-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Pricing
                        </p>
                        <div className="space-y-1 text-foreground">
                          <p className="font-medium">
                            {plan.price === 0 ? 'Free' : `$${plan.price} USD`}
                          </p>
                          <p className="text-xs text-muted-foreground">USD only</p>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          Limits
                        </p>
                        <div className="space-y-1 text-foreground">
                          <p>
                            {plan.tier === 'free'
                              ? `${plan.ad_limit ?? 0} ads`
                              : 'Unlimited ads'}
                          </p>
                          <p>
                            {plan.tier === 'free'
                              ? 'No external platform access'
                              : 'All Adverteese platforms'}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      {plan.ai_generation_enabled && <Badge variant="secondary">AI</Badge>}
                      {plan.advanced_features_enabled && (
                        <Badge variant="secondary">Advanced</Badge>
                      )}
                      {Array.isArray(plan.features) && plan.features.length > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {plan.features.length} custom features
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={plan.is_active}
                          onCheckedChange={() => togglePlanStatus(plan.id, plan.is_active)}
                        />
                        <span className={plan.is_active ? 'text-success' : 'text-muted-foreground'}>
                          {plan.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 sm:flex-none"
                          onClick={() => openEditModal(plan)}
                        >
                          <Edit2 className="mr-2 h-4 w-4" />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 sm:flex-none"
                          onClick={() => duplicatePlan(plan)}
                        >
                          <Copy className="mr-2 h-4 w-4" />
                          Duplicate
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1 sm:flex-none"
                          onClick={() => setShowDeleteDialog(plan.id)}
                        >
                          <Trash2 className="mr-2 h-4 w-4" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Create/Edit Modal */}
          <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
            <DialogContent className="max-h-[90vh] w-full max-w-4xl overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editingPlan ? 'Edit Plan' : 'Create New Plan'}</DialogTitle>
                <DialogDescription>
                  Configure plan details, pricing, and platform options.
                </DialogDescription>
              </DialogHeader>

              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                  <div className="space-y-10">
                    <section className="space-y-4">
                      <h3 className="text-lg font-semibold">Basic Information</h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="name"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Plan Name</FormLabel>
                              <FormControl>
                                <Input placeholder="e.g., Premium Plan" {...field} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="tier"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Tier</FormLabel>
                              <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select tier" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="free">Free</SelectItem>
                                  <SelectItem value="basic">Basic</SelectItem>
                                  <SelectItem value="premium">Premium</SelectItem>
                                  <SelectItem value="enterprise">Enterprise</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <FormField
                        control={form.control}
                        name="description"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Description</FormLabel>
                            <FormControl>
                              <Textarea
                                placeholder="Describe the plan features and benefits..."
                                {...field}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="is_active"
                        render={({ field }) => (
                          <FormItem className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">Active Status</FormLabel>
                              <div className="text-sm text-muted-foreground">
                                Enable this plan for new subscriptions
                              </div>
                            </div>
                            <FormControl>
                              <Switch checked={field.value} onCheckedChange={field.onChange} />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                    </section>

                    <Separator />

                    <section className="space-y-4">
                      <h3 className="text-lg font-semibold">Pricing & Billing</h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <FormField
                          control={form.control}
                          name="price"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Price (USD)</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  step="0.01"
                                  placeholder="29.99"
                                  {...field}
                                  onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                                  disabled={selectedTier === 'free'}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="ai_credit_cycle"
                          render={({ field }) => (
                            <FormItem className="w-full sm:w-48">
                              <FormLabel>Credit period</FormLabel>
                              <Select
                                value={field.value}
                                onValueChange={field.onChange}
                                disabled={!aiEnabled}
                              >
                                <FormControl>
                                  <SelectTrigger>
                                    <SelectValue placeholder="Select period" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="monthly">Per month</SelectItem>
                                  <SelectItem value="yearly">Per year</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormDescription>
                                Determines how often credits refresh for this plan.
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                      <FormField
                        control={form.control}
                        name="supports_yearly"
                        render={({ field }) => (
                          <FormItem className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="space-y-0.5">
                              <FormLabel className="text-base">Yearly billing</FormLabel>
                              <div className="text-sm text-muted-foreground">
                                Offer an annual checkout with its own pricing and credit allowances.
                              </div>
                            </div>
                            <FormControl>
                              <Switch
                                checked={field.value && selectedTier !== 'free'}
                                onCheckedChange={(checked) => field.onChange(checked)}
                                disabled={selectedTier === 'free'}
                              />
                            </FormControl>
                          </FormItem>
                        )}
                      />
                      {selectedTier !== 'free' && (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <FormField
                            control={form.control}
                            name="price_gbp"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>UK monthly price (GBP, optional)</FormLabel>
                                <FormControl>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    placeholder="25"
                                    value={field.value ?? ''}
                                    onChange={(e) =>
                                      field.onChange(
                                        e.target.value === '' ? null : parseFloat(e.target.value),
                                      )
                                    }
                                  />
                                </FormControl>
                                <FormDescription>
                                  UK customers are charged this in pounds. Leave empty to charge
                                  them the dollar price instead.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          {supportsYearly && (
                            <FormField
                              control={form.control}
                              name="price_yearly_gbp"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>UK yearly price (GBP, optional)</FormLabel>
                                  <FormControl>
                                    <Input
                                      type="number"
                                      step="0.01"
                                      placeholder="250"
                                      value={field.value ?? ''}
                                      onChange={(e) =>
                                        field.onChange(
                                          e.target.value === '' ? null : parseFloat(e.target.value),
                                        )
                                      }
                                    />
                                  </FormControl>
                                  <FormDescription>
                                    Pounds for annual billing in the UK.
                                  </FormDescription>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                        </div>
                      )}
                      {supportsYearly && selectedTier !== 'free' && (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <FormField
                            control={form.control}
                            name="price_yearly"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Yearly Price (USD)</FormLabel>
                                <FormControl>
                                  <Input
                                    type="number"
                                    step="0.01"
                                    placeholder="299.99"
                                    {...field}
                                    onChange={(e) =>
                                      field.onChange(parseFloat(e.target.value) || 0)
                                    }
                                    disabled={!supportsYearly}
                                  />
                                </FormControl>
                                <FormDescription>
                                  Customers see this when choosing annual billing.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>
                      )}
                      {selectedTier === 'free' ? (
                        <p className="text-sm text-muted-foreground">
                          Free tier pricing is fixed at $0 USD and restricted to the Adverteese ads
                          page.
                        </p>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          Dollar prices apply worldwide. Stripe can show other countries their own currency at checkout; UK customers pay the pound price above if one is set.
                        </p>
                      )}
                    </section>

                    <Separator />

                    <section className="space-y-4">
                      <h3 className="text-lg font-semibold">Limits & Features</h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <FormField
                          control={form.control}
                          name="ad_limit"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Ad Limit</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  placeholder="10"
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value) || 0)}
                                  disabled={selectedTier !== 'free'}
                                />
                              </FormControl>
                              {selectedTier !== 'free' && (
                                <p className="text-xs text-muted-foreground">
                                  Paid plans automatically include unlimited ads.
                                </p>
                              )}
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="max_platforms"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Max Platforms</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  placeholder="3"
                                  {...field}
                                  onChange={(e) => field.onChange(parseInt(e.target.value) || 1)}
                                  disabled={selectedTier !== 'free'}
                                />
                              </FormControl>
                              {selectedTier !== 'free' && (
                                <p className="text-xs text-muted-foreground">
                                  Paid plans include access to every Adverteese-supported platform.
                                </p>
                              )}
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>

                      <Separator />

                      <div className="space-y-4">
                        <FormField
                          control={form.control}
                          name="ai_generation_enabled"
                          render={({ field }) => (
                            <FormItem className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="space-y-0.5">
                                <FormLabel className="text-base">AI Generation</FormLabel>
                                <div className="text-sm text-muted-foreground">
                                  Enable AI-powered ad generation for this plan
                                </div>
                              </div>
                              <FormControl>
                                <Switch checked={field.value} onCheckedChange={field.onChange} />
                              </FormControl>
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="advanced_features_enabled"
                          render={({ field }) => (
                            <FormItem className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                              <div className="space-y-0.5">
                                <FormLabel className="text-base">Advanced Features</FormLabel>
                                <div className="text-sm text-muted-foreground">
                                  Enable advanced analytics and targeting options
                                </div>
                              </div>
                              <FormControl>
                                <Switch checked={field.value} onCheckedChange={field.onChange} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </div>

                      <div className="space-y-4 rounded-lg border p-4">
                        <div>
                          <FormLabel className="text-base">AI Credit Allocation</FormLabel>
                          <p className="text-sm text-muted-foreground">
                            Text generation consumes {AI_CREDIT_COSTS.text} credit, images use{' '}
                            {AI_CREDIT_COSTS.image} credit, and each video requires{' '}
                            {AI_CREDIT_COSTS.video} credits.
                          </p>
                        </div>
                        <FormField
                          control={form.control}
                          name="ai_generation_credits"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Total credits</FormLabel>
                              <FormControl>
                                <Input
                                  type="number"
                                  min="0"
                                  placeholder="200"
                                  {...field}
                                  disabled={!aiEnabled}
                                  onChange={(e) =>
                                    field.onChange(
                                      Number.isNaN(parseFloat(e.target.value))
                                        ? 0
                                        : parseFloat(e.target.value),
                                    )
                                  }
                                />
                              </FormControl>
                              <FormDescription>
                                With {field.value || 0} credits you can run ~
                                {AI_CREDIT_COSTS.text > 0
                                  ? ` ${Math.floor((field.value || 0) / AI_CREDIT_COSTS.text)} text`
                                  : ' 0 text'}
                                ,{' '}
                                {AI_CREDIT_COSTS.image > 0
                                  ? `${Math.floor((field.value || 0) / AI_CREDIT_COSTS.image)} image`
                                  : '0 image'}{' '}
                                and{' '}
                                {AI_CREDIT_COSTS.video > 0
                                  ? `${Math.floor((field.value || 0) / AI_CREDIT_COSTS.video)} video`
                                  : '0 video'}{' '}
                                generations per billing cycle.
                              </FormDescription>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                        {supportsYearly && selectedTier !== 'free' && aiEnabled && (
                          <FormField
                            control={form.control}
                            name="ai_generation_credits_yearly"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Yearly credits</FormLabel>
                                <FormControl>
                                  <Input
                                    type="number"
                                    min="0"
                                    placeholder="2400"
                                    {...field}
                                    disabled={!supportsYearly || !aiEnabled}
                                    onChange={(e) =>
                                      field.onChange(
                                        Number.isNaN(parseFloat(e.target.value))
                                          ? 0
                                          : parseFloat(e.target.value),
                                      )
                                    }
                                  />
                                </FormControl>
                                <FormDescription>
                                  Annual subscribers receive this credit allocation each year.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        )}
                      </div>

                      <Separator />

                      <FormField
                        control={form.control}
                        name="features"
                        render={() => (
                          <FormItem>
                            <div className="mb-4">
                              <FormLabel className="text-base">Plan Features</FormLabel>
                              <div className="text-sm text-muted-foreground">
                                Select the features included in this plan
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {defaultFeatures.map((feature) => (
                                <FormField
                                  key={feature}
                                  control={form.control}
                                  name="features"
                                  render={({ field }) => {
                                    return (
                                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                                        <FormControl>
                                          <Checkbox
                                            checked={field.value?.includes(feature)}
                                            onCheckedChange={(checked) => {
                                              return checked
                                                ? field.onChange([...field.value, feature])
                                                : field.onChange(
                                                    field.value?.filter(
                                                      (value) => value !== feature,
                                                    ),
                                                  );
                                            }}
                                          />
                                        </FormControl>
                                        <FormLabel className="text-sm font-normal">
                                          {feature}
                                        </FormLabel>
                                      </FormItem>
                                    );
                                  }}
                                />
                              ))}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </section>

                    <Separator />

                    <section className="space-y-4">
                      <h3 className="text-lg font-semibold">Publishing Platforms</h3>
                      <FormField
                        control={form.control}
                        name="allowed_platforms"
                        render={() => (
                          <FormItem>
                            <div className="mb-4">
                              <FormLabel className="text-base">Allowed Platforms</FormLabel>
                              <div className="text-sm text-muted-foreground">
                                {selectedTier === 'free'
                                  ? 'Free plans cannot publish to external platforms.'
                                  : 'Select which admin-enabled platforms this plan can use. Disabled platforms are unavailable across the workspace.'}
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {availablePlatforms.map((platform) => (
                                <FormField
                                  key={platform.id}
                                  control={form.control}
                                  name="allowed_platforms"
                                  render={({ field }) => {
                                    return (
                                      <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                                        <FormControl>
                                          <Checkbox
                                            checked={field.value?.includes(platform.id)}
                                            onCheckedChange={(checked) => {
                                              const current = new Set<
                                                Database['public']['Enums']['publishing_platform']
                                              >(field.value ?? []);
                                              const targets = resolveMetaTargets(platform.id);

                                              if (checked) {
                                                targets.forEach((target) =>
                                                  current.add(
                                                    target as Database['public']['Enums']['publishing_platform'],
                                                  ),
                                                );
                                              } else {
                                                targets.forEach((target) =>
                                                  current.delete(
                                                    target as Database['public']['Enums']['publishing_platform'],
                                                  ),
                                                );
                                              }

                                              field.onChange(Array.from(current));
                                            }}
                                          />
                                        </FormControl>
                                        <FormLabel className="text-sm font-normal">
                                          {platform.label}
                                        </FormLabel>
                                      </FormItem>
                                    );
                                  }}
                                />
                              ))}
                            </div>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </section>
                  </div>

                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowCreateModal(false)}
                      className="w-full sm:w-auto"
                    >
                      <X className="w-4 h-4 mr-2" />
                      Cancel
                    </Button>
                    <Button type="submit" className="w-full sm:w-auto">
                      <Save className="w-4 h-4 mr-2" />
                      {editingPlan ? 'Update Plan' : 'Create Plan'}
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>

          {/* Delete Confirmation Dialog */}
          <Dialog open={!!showDeleteDialog} onOpenChange={() => setShowDeleteDialog(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete Subscription Plan</DialogTitle>
                <DialogDescription>
                  This action cannot be undone and may affect existing subscriptions.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Are you sure you want to delete this subscription plan? This action cannot be
                  undone and may affect existing subscriptions.
                </p>
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                  <Button
                    variant="outline"
                    onClick={() => setShowDeleteDialog(null)}
                    className="w-full sm:w-auto"
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => showDeleteDialog && deletePlan(showDeleteDialog)}
                    className="w-full sm:w-auto"
                  >
                    Delete Plan
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>

          {/* Bulk Action Confirmation */}
          <AlertDialog open={!!bulkAction} onOpenChange={() => setBulkAction(null)}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Confirm Bulk Action</AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to {bulkAction} {selectedPlans.length} selected plan
                  {selectedPlans.length !== 1 ? 's' : ''}?
                  {bulkAction === 'delete' && ' This action cannot be undone.'}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleBulkAction}>
                  {bulkAction === 'activate' && 'Activate Plans'}
                  {bulkAction === 'deactivate' && 'Deactivate Plans'}
                  {bulkAction === 'delete' && 'Delete Plans'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
      </div>
    </DashboardLayout>
  );
}
