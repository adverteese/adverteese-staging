import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { SystemSettings, SystemSettingsRow } from '@/types/system-settings';

export const useGlobalSettings = () => {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSettings = async () => {
    const { data, error } = await supabase
      .from('system_settings')
      .select('settings')
      .eq('id', 1)
      .single();

    if (!error && data?.settings) {
      setSettings((data as SystemSettingsRow).settings);
    }
  };

  useEffect(() => {
    fetchSettings().finally(() => setLoading(false));
  }, []);

  return { settings, loading, refreshSettings: fetchSettings };
};
