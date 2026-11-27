// @ts-nocheck
'use client';

import { useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export default function SubscribeForm() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const hcaptchaRef = useRef<HCaptchaRef>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!captchaToken) {
      toast.error('Please verify you are human');
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('newsletter-subscribe', {
        body: { email, source: 'site', captchaToken },
      });
      setLoading(false);
      if (error) {
        const status = (error as { status?: number }).status;
        const isUnreachable =
          !status || status === 0 || error.message?.toLowerCase()?.includes('fetch');
        const message = isUnreachable
          ? 'Unable to reach the service. Please check your internet connection or try again later.'
          : error.message || 'Failed to subscribe.';
        toast.error(message);
      } else if (data?.error) {
        toast.error(data.error);
      } else {
        toast.success('Subscribed successfully');
        setEmail('');
        setCaptchaToken(null);
        hcaptchaRef.current?.resetCaptcha();
      }
    } catch (error: unknown) {
      const err = error as Error & {
        status?: number;
        context?: { url?: string };
        url?: string;
      };
      const status = err.status;
      const url = err.context?.url || err.url;
      console.error('Error subscribing to newsletter:', { error: err, status, url });
      const isUnreachable =
        !status || status === 0 || err.message?.toLowerCase()?.includes('fetch');
      const message = isUnreachable
        ? 'Unable to reach the service. Please check your internet connection or try again later.'
        : err.message || 'Failed to subscribe. Please try again.';
      toast.error(message);
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2 max-w-sm">
      <div className="flex gap-2">
        <Input
          type="email"
          placeholder="Your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <Button
          type="submit"
          disabled={loading || !captchaToken}
          title={!captchaToken ? 'Please complete the CAPTCHA' : undefined}
        >
          {loading ? 'Submitting...' : 'Subscribe'}
        </Button>
      </div>
      <HCaptcha
        onVerify={setCaptchaToken}
        onExpire={() => setCaptchaToken(null)}
        ref={hcaptchaRef}
      />
    </form>
  );
}
