'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { InfoTip } from '@/components/ui/info-tip';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

const SWITCH_KEY = 'planning_steps';

// Admin on/off switch for the extra thinking Anabel does before and after
// writing an ad (Planner, Strategist, Checker). Off means Anabel writes ads
// the simple way, as before.
export default function PlanningStepsSwitch() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('app_feature_switches')
        .select('enabled')
        .eq('key', SWITCH_KEY)
        .maybeSingle();
      if (!cancelled) setEnabled(data ? data.enabled !== false : true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const change = async (next: boolean) => {
    const previous = enabled;
    setEnabled(next);
    setSaving(true);
    const { error } = await supabase.from('app_feature_switches').upsert({
      key: SWITCH_KEY,
      enabled: next,
      updated_by: user?.id ?? null,
      updated_at: new Date().toISOString(),
    });
    setSaving(false);
    if (error) {
      setEnabled(previous);
      toast.error('Could not save the change');
    } else {
      toast.success(next ? 'Planning steps are on' : 'Planning steps are off');
    }
  };

  if (enabled === null) return null;

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>
          Anabel&apos;s planning steps
          <InfoTip term="planningSteps" />
        </CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        <Label htmlFor="planning-steps" className="text-sm text-muted-foreground">
          {enabled ? 'On for Premium plans' : 'Off for everyone'}
        </Label>
        <Switch
          id="planning-steps"
          checked={enabled}
          disabled={saving}
          onCheckedChange={(value) => void change(value)}
        />
      </CardContent>
    </Card>
  );
}
