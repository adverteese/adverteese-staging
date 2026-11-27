'use client';

import { InfoTip } from '@/components/ui/info-tip';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

type TrackingStatus = 'set_up' | 'not_set_up' | 'not_sure';

const OPTIONS: { value: TrackingStatus; label: string }[] = [
  { value: 'set_up', label: 'Yes' },
  { value: 'not_set_up', label: 'No' },
  { value: 'not_sure', label: 'Not sure' },
];

// One simple question. The answer decides whether we can trust "results"
// reported by the ad platforms, so the What worked card stays honest.
export default function TrackingStatusCard({ userId }: { userId?: string }) {
  const [status, setStatus] = useState<TrackingStatus | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!userId) return;
      const { data } = await supabase
        .from('profiles')
        .select('tracking_status')
        .eq('user_id', userId)
        .maybeSingle();
      const value = data?.tracking_status;
      if (!cancelled) {
        setStatus(value === 'set_up' || value === 'not_set_up' ? value : 'not_sure');
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const choose = async (next: TrackingStatus) => {
    if (!userId || saving || next === status) return;
    setSaving(true);
    const previous = status;
    setStatus(next);
    const { error } = await supabase
      .from('profiles')
      .update({ tracking_status: next })
      .eq('user_id', userId);
    setSaving(false);
    if (error) {
      setStatus(previous);
      toast.error('Could not save your answer. Please try again.');
      return;
    }
    toast.success('Saved');
  };

  if (!userId || status === null) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Does your website already track results from ads?<InfoTip term="tracking" /></CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          This is about what you already have, not what you want. Tracking is a small piece of
          code on your website, or a lead form, that lets the ad platforms count enquiries and
          sales after someone clicks your ad. Not sure? Choose &quot;Not sure&quot; and we will
          show clicks only. Adverteese always records your ad results itself either way.</p>
        <p className="text-sm text-muted-foreground">
          Every website link we publish carries a small label, so your own website statistics
          can show visitors who came from Adverteese. Your link still opens the same page.</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Do you track results">
          {OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant={status === option.value ? 'default' : 'outline'}
              aria-pressed={status === option.value}
              disabled={saving}
              onClick={() => void choose(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
