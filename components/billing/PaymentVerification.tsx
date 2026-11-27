import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { RefreshCw } from 'lucide-react';

export const PaymentVerification = () => {
  const [verifying, setVerifying] = useState(false);

  const verifyPayments = async () => {
    setVerifying(true);
    try {
      // Always try refreshing first to avoid stale/expired access tokens.
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
      let accessToken = refreshed?.session?.access_token || undefined;

      if (!accessToken) {
        if (refreshError) {
          console.warn('refreshSession failed before payment verification:', refreshError);
        }
        const { data: sessionData } = await supabase.auth.getSession();
        accessToken = sessionData?.session?.access_token || undefined;
      }

      if (!accessToken) {
        toast.error('Session expired. Please sign in again.');
        return;
      }

      const { data, error } = await supabase.functions.invoke('verify-payment-status', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (error) throw error;

      toast.success(data.message || 'Payment verification completed');

      // Trigger a custom event to refresh billing data
      window.dispatchEvent(new CustomEvent('billing-refresh'));

      // Small delay before reload to allow for notifications
      setTimeout(() => {
        window.location.reload();
      }, 1000);
    } catch (error) {
      console.error('Error verifying payments:', error);
      const message = error instanceof Error ? error.message : 'Failed to verify payment status. Please try again.';
      toast.error(message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <Button onClick={verifyPayments} disabled={verifying} variant="outline" size="sm">
      <RefreshCw className={`w-4 h-4 mr-2 ${verifying ? 'animate-spin' : ''}`} />
      {verifying ? 'Verifying...' : 'Verify Payment Status'}
    </Button>
  );
};
