'use client';

import { useCallback, useEffect, useState } from 'react';
import { InfoTip } from '@/components/ui/info-tip';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

// These two tables are new, so they are not in the generated types yet.
const db = supabase as unknown as {
  from: (table: string) => any;
};

interface Settings {
  enabled: boolean;
  pixel_id: string | null;
  test_event_code: string | null;
  consent_confirmed_at: string | null;
}

interface EventRow {
  status: 'pending' | 'sent' | 'failed' | 'skipped';
  detail: string | null;
  created_at: string;
}

// Off by default. When on, an enquiry sent through Adverteese is reported to
// the business's OWN Meta tracking, but only if the visitor also ticked a
// consent box. No names, emails or messages are ever sent.
export default function MetaReportingCard({ userId }: { userId?: string }) {
  const [settings, setSettings] = useState<Settings>({
    enabled: false,
    pixel_id: null,
    test_event_code: null,
    consent_confirmed_at: null,
  });
  const [pixel, setPixel] = useState('');
  const [testCode, setTestCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data } = await db
      .from('meta_conversion_settings')
      .select('enabled, pixel_id, test_event_code, consent_confirmed_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (data) {
      setSettings(data as Settings);
      setPixel(data.pixel_id ?? '');
      setTestCode(data.test_event_code ?? '');
      setConfirmed(Boolean(data.consent_confirmed_at));
    }
    const { data: rows } = await db
      .from('meta_conversion_events')
      .select('status, detail, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(20);
    setEvents((rows ?? []) as EventRow[]);
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (nextEnabled: boolean) => {
    if (!userId || saving) return;
    const cleanPixel = pixel.trim();
    if (nextEnabled) {
      if (!/^[0-9]{8,20}$/.test(cleanPixel)) {
        toast.error('Enter your Meta pixel ID. It is a number of 8 to 20 digits.');
        return;
      }
      if (!confirmed) {
        toast.error('Please tick the confirmation box first.');
        return;
      }
    }
    setSaving(true);
    const { error } = await db.from('meta_conversion_settings').upsert(
      {
        user_id: userId,
        enabled: nextEnabled,
        pixel_id: cleanPixel || null,
        test_event_code: testCode.trim() || null,
        consent_confirmed_at: confirmed
          ? settings.consent_confirmed_at ?? new Date().toISOString()
          : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    );
    setSaving(false);
    if (error) {
      toast.error('Could not save. Please try again.');
      return;
    }
    toast.success(nextEnabled ? 'Enquiry reporting is on' : 'Saved');
    await load();
  };

  if (!userId || !loaded) return null;

  const sent = events.filter((e) => e.status === 'sent').length;
  const failed = events.filter((e) => e.status === 'failed');

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          Tell Meta when an ad leads to an enquiry
          <InfoTip term="metaReporting" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Optional and off by default. When it is on, and the person who sends you an enquiry
          also ticks a consent box, your own Meta tracking is told that an enquiry happened.
          Meta can then learn which of your ads work. Names, emails and messages are never sent.
        </p>

        <div className="flex items-center gap-3">
          <Switch
            checked={settings.enabled}
            disabled={saving}
            onCheckedChange={(value) => void save(value === true)}
            aria-label="Report enquiries to Meta"
          />
          <span className="text-sm">{settings.enabled ? 'On' : 'Off'}</span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="meta-pixel">Your Meta pixel ID<InfoTip term="metaPixel" /></Label>
            <Input
              id="meta-pixel"
              inputMode="numeric"
              value={pixel}
              onChange={(e) => setPixel(e.target.value)}
              placeholder="e.g. 123456789012345"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="meta-test">Test code (optional)<InfoTip term="metaTestCode" /></Label>
            <Input
              id="meta-test"
              value={testCode}
              onChange={(e) => setTestCode(e.target.value)}
              placeholder="Only while testing"
            />
          </div>
        </div>

        <div className="flex items-start gap-3">
          <Checkbox
            id="meta-confirm"
            checked={confirmed}
            onCheckedChange={(value) => setConfirmed(value === true)}
          />
          <Label htmlFor="meta-confirm" className="text-sm font-normal leading-snug">
            I confirm that this Meta Pixel belongs to my business, that my Privacy Policy
            informs visitors about Meta ad conversion measurement, and that I authorize
            Adverteese to transmit consented conversion events to Meta on my behalf.
          </Label>
        </div>

        <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => void save(settings.enabled)}>
          Save details
        </Button>

        <p className="text-sm text-muted-foreground">
          Only works with your own connected Meta account. Ads that run through Adverteese&apos;s
          own accounts are not reported, so your results are never mixed with other businesses.
        </p>

        {events.length > 0 && (
          <div className="text-sm">
            <p>Recent enquiries reported to Meta: {sent} of {events.length}.</p>
            {failed.length > 0 && (
              <p className="text-muted-foreground">
                Latest problem: {failed[0].detail || 'Meta did not accept the report.'}
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
