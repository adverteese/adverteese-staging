import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

interface TwoFactorAuth {
  id: string;
  user_id: string;
  secret: string;
  is_enabled: boolean;
  backup_codes: string[];
  created_at: string;
  updated_at: string;
}

export function use2FA() {
  const { user, userProfile } = useAuth();
  const [twoFactorData, setTwoFactorData] = useState<TwoFactorAuth | null>(null);
  const [loading, setLoading] = useState(false);

  const isEnabled = userProfile?.two_factor_enabled || false;

  const fetchTwoFactorData = useCallback(async () => {
    if (!user) return;

    try {
      const { data, error } = await supabase
        .from('user_two_factor_auth')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (error) {
        console.error('Error fetching 2FA data:', error);
        return;
      }

      setTwoFactorData(data);
    } catch (error) {
      console.error('Error fetching 2FA data:', error);
    }
  }, [user]);

  useEffect(() => {
    if (user && isEnabled) {
      fetchTwoFactorData();
    }
  }, [user, isEnabled, fetchTwoFactorData]);

  const setup2FA = async () => {
    if (!user) return null;

    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: { action: 'generate' },
      });

      if (error) throw error;

      return {
        secret: data.secret,
        qrcode: data.qrcode,
      };
    } catch (error) {
      console.error('Error setting up 2FA:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const verify2FA = async (code: string) => {
    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: {
          action: 'verify',
          code,
        },
      });

      if (error) throw error;

      return data.valid;
    } catch (error) {
      console.error('Error verifying 2FA:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const enable2FA = async (code: string) => {
    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: {
          action: 'enable',
          code,
        },
      });

      if (error) throw error;

      if (data.success) {
        await fetchTwoFactorData();
        return {
          success: true,
          backupCodes: data.backupCodes,
        };
      }

      return { success: false };
    } catch (error) {
      console.error('Error enabling 2FA:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const disable2FA = async () => {
    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: { action: 'disable' },
      });

      if (error) throw error;

      if (data.success) {
        setTwoFactorData(null);
      }

      return data.success;
    } catch (error) {
      console.error('Error disabling 2FA:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const verifyLogin2FA = async (email: string, code: string, isBackupCode = false) => {
    try {
      const { data, error } = await supabase.functions.invoke('verify-2fa', {
        body: {
          email,
          code,
          isBackupCode,
        },
      });

      if (error) throw error;

      return {
        valid: data.valid,
        userId: data.userId,
      };
    } catch (error) {
      console.error('Error verifying login 2FA:', error);
      throw error;
    }
  };

  return {
    isEnabled,
    twoFactorData,
    loading,
    setup2FA,
    verify2FA,
    enable2FA,
    disable2FA,
    verifyLogin2FA,
    refreshData: fetchTwoFactorData,
  };
}
