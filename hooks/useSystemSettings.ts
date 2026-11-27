import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
  useCallback,
} from 'react';
import { supabase } from '@/integrations/supabase/client';
import logger from '@/lib/logger';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';

export interface SystemSettings {
  siteName: string;
  siteDescription: string;
  supportEmail: string;
  maintenanceMode: boolean;
  userRegistration: boolean;
  emailVerification: boolean;
  autoApproveAds: boolean;
  maxAdDuration: number;
  maxFileSize: number;
  allowedFileTypes: string[];
  stripeEnabled: boolean;
  emailNotifications: boolean;
  smsNotifications: boolean;
  twoFactorAuth: boolean;
  recaptchaEnabled: boolean;
  liveChatEnabled: boolean;
  featuredAdDailyFee: number;
  defaultCurrency: string;
}

interface SystemSettingsRow {
  id: number;
  settings: SystemSettings;
}

interface SystemSettingsContextType {
  settings: SystemSettings | null;
  loading: boolean;
  error: string | null;
  refreshSettings: () => Promise<void>;
}

const DEFAULT_SETTINGS: SystemSettings = {
  siteName: '',
  siteDescription: '',
  supportEmail: '',
  maintenanceMode: false,
  userRegistration: true,
  emailVerification: false,
  autoApproveAds: false,
  maxAdDuration: 30,
  maxFileSize: 10485760,
  allowedFileTypes: [],
  stripeEnabled: false,
  emailNotifications: true,
  smsNotifications: false,
  twoFactorAuth: false,
  recaptchaEnabled: false,
  liveChatEnabled: false,
  featuredAdDailyFee: 0,
  defaultCurrency: 'USD',
};

const SystemSettingsContext = createContext<SystemSettingsContextType | undefined>(undefined);

export const SystemSettingsProvider = ({ children }: { children: ReactNode }) => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const { session } = useAuth();

  const STORAGE_KEY = 'system_settings';

  const fetchSettings = useCallback(async () => {
    if (!session?.access_token) {
      return;
    }
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    try {
      const { data, error: fetchError } = await supabase
        .from('system_settings')
        // @ts-expect-error signal is currently not typed in supabase
        .select('settings', { signal: controller.signal })
        .eq('id', 1)
        .single();

      if (fetchError) {
        throw fetchError;
      }

      const newSettings = (data as SystemSettingsRow | null)?.settings ?? DEFAULT_SETTINGS;
      setSettings(newSettings);
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
      }
    } catch (err) {
      logger.error('Failed to load system settings', err);
      const cached = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
      if (cached) {
        setSettings(JSON.parse(cached));
      } else {
        setSettings(DEFAULT_SETTINGS);
      }
      setError('Failed to load system settings');
      toast({
        variant: 'destructive',
        description: 'Failed to load system settings. Using last known or default values.',
      });
    } finally {
      clearTimeout(timeoutId);
      controller.abort();
      setLoading(false);
    }
  }, [session?.access_token, toast]);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    fetchSettings();
  }, [session?.access_token, fetchSettings]);

  return React.createElement(
    SystemSettingsContext.Provider,
    {
      value: {
        settings,
        loading,
        error,
        refreshSettings: fetchSettings,
      },
    },
    children,
  );
};

export const useSystemSettings = () => {
  const context = useContext(SystemSettingsContext);
  if (context === undefined) {
    throw new Error('useSystemSettings must be used within a SystemSettingsProvider');
  }
  return context;
};
