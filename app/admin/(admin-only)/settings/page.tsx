'use client';

/**
 * How it works: Renders the admin system settings console, loading persisted values, enforcing
 * validation, and saving sanitised updates back to Supabase. Helper utilities guard against
 * undefined/unsafe values to keep inputs controlled.
 * How to run: Access via the admin dashboard route. Ensure Supabase credentials are configured.
 * Assumptions: A single settings row exists in Supabase keyed by id=1.
 * Limits: Only manages settings defined in SystemSettings; extend helpers and schema when expanding.
 */
import { InfoTip } from '@/components/ui/info-tip';
import { useState, useEffect, useCallback } from 'react';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useGlobalSettings } from '@/hooks/useGlobalSettings';
import { supabase } from '@/integrations/supabase/client';
import type { SystemSettings } from '@/types/system-settings';
import {
  DEFAULT_SYSTEM_SETTINGS,
  sanitizeSystemSettings,
  coercePositiveNumberInput,
} from '@/utils/systemSettings';

import { Settings, CreditCard, Shield, Save } from 'lucide-react';

const AdminSettings = () => {
  const { toast } = useToast();
  const { refreshSettings } = useGlobalSettings();

  const [settings, setSettings] = useState<SystemSettings>(() =>
    sanitizeSystemSettings(DEFAULT_SYSTEM_SETTINGS),
  );

  const [settingsErrors, setSettingsErrors] = useState({
    siteName: '',
    supportEmail: '',
    maxAdDuration: '',
    maxFileSize: '',
    featuredAdDailyFee: '',
  });
  const isSettingsValid = Object.values(settingsErrors).every((e) => !e);
  const [newFileType, setNewFileType] = useState('');
  const [loading, setLoading] = useState(false);

  // Load settings from Supabase on component mount
  useEffect(() => {
    const loadSettings = async () => {
      const { data, error } = await supabase
        .from('system_settings')
        .select('settings')
        .eq('id', 1)
        .single();
      if (error) {
        console.error('Error loading settings:', error);
        return;
      }
      if (data?.settings) {
        setSettings(sanitizeSystemSettings(data.settings));
      }
    };
    loadSettings();
  }, []);

  const handleSettingChange = <K extends keyof SystemSettings>(
    key: K,
    value: SystemSettings[K] | string,
  ) => {
    setSettings((prev) => {
      if (key === 'allowedFileTypes') {
      if (typeof value === 'string') {
        const cleaned = value.toLowerCase();
        if (prev.allowedFileTypes.includes(cleaned)) {
          return prev;
        }
        return { ...prev, allowedFileTypes: [...prev.allowedFileTypes, cleaned] };
      }
      return { ...prev, allowedFileTypes: value as string[] };
    }

    if (key === 'featuredAdDailyFee') {
      const numericValue =
        typeof value === 'string'
          ? coercePositiveNumberInput(value, prev.featuredAdDailyFee)
          : typeof value === 'number'
            ? value
            : prev.featuredAdDailyFee;
      return { ...prev, featuredAdDailyFee: numericValue };
    }
    return { ...prev, [key]: value };
  });
  };

  const addFileType = () => {
    const cleaned = newFileType.trim().toLowerCase().replace(/^\./, '');
    if (cleaned && /^[a-z0-9]+$/.test(cleaned) && !settings.allowedFileTypes.includes(cleaned)) {
      setSettings((prev) => ({
        ...prev,
        allowedFileTypes: [...prev.allowedFileTypes, cleaned],
      }));
    }
    setNewFileType('');
  };

  const validateSettings = useCallback(
    (current: SystemSettings = settings): boolean => {
      const errors = {
        siteName: '',
        supportEmail: '',
        maxAdDuration: '',
        maxFileSize: '',
        featuredAdDailyFee: '',
      };

      if (!current.siteName.trim()) {
        errors.siteName = 'Site name is required';
      }

      if (!current.supportEmail.trim()) {
        errors.supportEmail = 'Support email is required';
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current.supportEmail)) {
        errors.supportEmail = 'Invalid email address';
      }

      if (!current.maxAdDuration || current.maxAdDuration <= 0) {
        errors.maxAdDuration = 'Max ad duration must be greater than 0';
      }

      if (!current.maxFileSize || current.maxFileSize <= 0) {
        errors.maxFileSize = 'Max file size must be greater than 0';
      }

      if (!current.featuredAdDailyFee || current.featuredAdDailyFee <= 0) {
        errors.featuredAdDailyFee = 'Featured ad fee must be greater than 0';
      }

      setSettingsErrors(errors);
      return Object.values(errors).every((e) => !e);
    },
    [settings],
  );

  useEffect(() => {
    validateSettings(settings);
  }, [settings, validateSettings]);

  const saveSettings = async () => {
    if (!validateSettings()) {
      toast({
        title: 'Validation Error',
        description: 'Please fix the form errors before saving.',
        variant: 'destructive',
      });
      return;
    }
    setLoading(true);
    try {
      const sanitized = sanitizeSystemSettings(settings);
      const updatedSettings = { ...sanitized };
      const { error } = await supabase
        .from('system_settings')
        .upsert({ id: 1, settings: updatedSettings });
      setSettings(updatedSettings);
      if (error) throw error;
      await refreshSettings();
      toast({
        title: 'Settings saved',
        description: 'Your system settings have been updated successfully.',
      });
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast({
        title: 'Error',
        description: 'Failed to save settings. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <DashboardLayout
      title="System Settings"
      subtitle="Configure platform settings and integrations"
    >
      <div className="space-y-6">
        <Tabs defaultValue="general" className="space-y-6">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="features">Features</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
            <TabsTrigger value="security">Security</TabsTrigger>
            <TabsTrigger value="integrations">Integrations</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Settings className="w-5 h-5" />
                  <span>General Settings</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="siteName">Site Name</Label>
                    <Input
                      id="siteName"
                      value={settings.siteName}
                      onChange={(e) => handleSettingChange('siteName', e.target.value)}
                      className={
                        settingsErrors.siteName ? 'border-red-500 focus-visible:ring-red-500' : ''
                      }
                    />
                    {settingsErrors.siteName && (
                      <p className="text-sm text-red-500">{settingsErrors.siteName}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="supportEmail">Support Email</Label>
                    <Input
                      id="supportEmail"
                      type="email"
                      value={settings.supportEmail}
                      onChange={(e) => handleSettingChange('supportEmail', e.target.value)}
                      className={
                        settingsErrors.supportEmail
                          ? 'border-red-500 focus-visible:ring-red-500'
                          : ''
                      }
                    />
                    {settingsErrors.supportEmail && (
                      <p className="text-sm text-red-500">{settingsErrors.supportEmail}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="siteUrl">Site URL</Label>
                    <Input
                      id="siteUrl"
                      value={settings.siteUrl}
                      onChange={(e) => handleSettingChange('siteUrl', e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="logoUrl">Logo URL</Label>
                    <Input
                      id="logoUrl"
                      value={settings.logoUrl}
                      onChange={(e) => handleSettingChange('logoUrl', e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="defaultCurrency">Default Currency<InfoTip term="adminDefaultCurrency" /></Label>
                    <Input
                      id="defaultCurrency"
                      value={settings.defaultCurrency}
                      onChange={(e) => handleSettingChange('defaultCurrency', e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timezone">Timezone</Label>
                    <Input
                      id="timezone"
                      value={settings.timezone}
                      onChange={(e) => handleSettingChange('timezone', e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="siteDescription">Site Description</Label>
                  <Textarea
                    id="siteDescription"
                    value={settings.siteDescription}
                    onChange={(e) => handleSettingChange('siteDescription', e.target.value)}
                    rows={3}
                  />
                </div>

                <Separator />

                <div className="space-y-4">
                  <h3 className="text-lg font-semibold">System Controls</h3>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="maintenanceMode">Maintenance Mode<InfoTip term="adminMaintenanceMode" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Temporarily disable the platform for maintenance
                      </p>
                    </div>
                    <Switch
                      id="maintenanceMode"
                      checked={settings.maintenanceMode}
                      onCheckedChange={(checked) => handleSettingChange('maintenanceMode', checked)}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="userRegistration">User Registration<InfoTip term="adminUserRegistration" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Allow new users to register on the platform
                      </p>
                    </div>
                    <Switch
                      id="userRegistration"
                      checked={settings.userRegistration}
                      onCheckedChange={(checked) =>
                        handleSettingChange('userRegistration', checked)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="emailVerification">Email Verification<InfoTip term="adminEmailVerification" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Require email verification for new accounts
                      </p>
                    </div>
                    <Switch
                      id="emailVerification"
                      checked={settings.emailVerification}
                      onCheckedChange={(checked) =>
                        handleSettingChange('emailVerification', checked)
                      }
                    />
                  </div>
                </div>

                <Button
                  onClick={saveSettings}
                  disabled={loading || !isSettingsValid}
                  className="w-full"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {loading ? 'Saving...' : 'Save General Settings'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="features" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Ad Management Features</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <Label htmlFor="autoApproveAds">Auto-approve Ads<InfoTip term="adminAutoApprove" /></Label>
                    <p className="text-sm text-muted-foreground">
                      Automatically approve new ads without manual review
                    </p>
                  </div>
                  <Switch
                    id="autoApproveAds"
                    checked={settings.autoApproveAds}
                    onCheckedChange={(checked) => handleSettingChange('autoApproveAds', checked)}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label htmlFor="maxAdDuration">Max Ad Duration (days)<InfoTip term="adminMaxAdDuration" /></Label>
                    <Input
                      id="maxAdDuration"
                      type="number"
                      value={settings.maxAdDuration}
                      onChange={(e) =>
                        handleSettingChange(
                          'maxAdDuration',
                          coercePositiveNumberInput(e.target.value, settings.maxAdDuration),
                        )
                      }
                      className={
                        settingsErrors.maxAdDuration
                          ? 'border-red-500 focus-visible:ring-red-500'
                          : ''
                      }
                    />
                    {settingsErrors.maxAdDuration && (
                      <p className="text-sm text-red-500">{settingsErrors.maxAdDuration}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="maxFileSize">Max File Size (MB)</Label>
                    <Input
                      id="maxFileSize"
                      type="number"
                      value={settings.maxFileSize}
                      onChange={(e) =>
                        handleSettingChange(
                          'maxFileSize',
                          coercePositiveNumberInput(e.target.value, settings.maxFileSize),
                        )
                      }
                      className={
                        settingsErrors.maxFileSize
                          ? 'border-red-500 focus-visible:ring-red-500'
                          : ''
                      }
                    />
                    {settingsErrors.maxFileSize && (
                      <p className="text-sm text-red-500">{settingsErrors.maxFileSize}</p>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Allowed File Types</Label>
                  <div className="flex flex-wrap gap-2">
                    {settings.allowedFileTypes.map((type) => (
                      <Badge key={type} variant="secondary" className="flex items-center gap-1">
                        .{type}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="ml-1 h-4 w-4 text-xs"
                          onClick={() =>
                            handleSettingChange(
                              'allowedFileTypes',
                              settings.allowedFileTypes.filter((t) => t !== type),
                            )
                          }
                        >
                          ×
                        </Button>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      value={newFileType}
                      onChange={(e) => setNewFileType(e.target.value)}
                      placeholder="e.g. jpg"
                      className="w-32"
                    />
                    <Button type="button" onClick={() => addFileType()}>
                      Add
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Configure allowed file types for ad uploads
                  </p>
                </div>

                <Button
                  onClick={saveSettings}
                  disabled={loading || !isSettingsValid}
                  className="w-full"
                >
                  <Save className="w-4 h-4 mr-2" />
                  {loading ? 'Saving...' : 'Save Feature Settings'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payments" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <CreditCard className="w-5 h-5" />
                  <span>Payment Gateway Settings</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="stripeEnabled">Stripe Gateway<InfoTip term="adminStripeGateway" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Enable Stripe for global payments
                      </p>
                    </div>
                    <Switch
                      id="stripeEnabled"
                      checked={settings.stripeEnabled}
                      onCheckedChange={(checked) => handleSettingChange('stripeEnabled', checked)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="featuredAdDailyFee">Featured Ad Daily Fee<InfoTip term="adminFeaturedFee" /></Label>
                    <Input
                      id="featuredAdDailyFee"
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={String(settings.featuredAdDailyFee ?? '')}
                      onChange={(event) =>
                        handleSettingChange('featuredAdDailyFee', event.target.value)
                      }
                    />
                    <p className="text-xs text-muted-foreground">
                      Sets the base price charged for each day an advertiser promotes a featured ad.
                    </p>
                    {settingsErrors.featuredAdDailyFee && (
                      <p className="text-xs text-destructive">
                        {settingsErrors.featuredAdDailyFee}
                      </p>
                    )}
                  </div>
                </div>

                <Button onClick={saveSettings} disabled={loading} className="w-full">
                  <Save className="w-4 h-4 mr-2" />
                  {loading ? 'Saving...' : 'Save Payment Settings'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Shield className="w-5 h-5" />
                  <span>Security Settings</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="twoFactorAuth">Two-Factor Authentication<InfoTip term="adminTwoFactor" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Require 2FA for admin accounts
                      </p>
                    </div>
                    <Switch
                      id="twoFactorAuth"
                      checked={settings.twoFactorAuth}
                      onCheckedChange={(checked) => handleSettingChange('twoFactorAuth', checked)}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="recaptchaEnabled">reCAPTCHA Protection<InfoTip term="adminRecaptcha" /></Label>
                      <p className="text-sm text-muted-foreground">
                        Enable reCAPTCHA for forms and registration
                      </p>
                    </div>
                    <Switch
                      id="recaptchaEnabled"
                      checked={settings.recaptchaEnabled}
                      onCheckedChange={(checked) =>
                        handleSettingChange('recaptchaEnabled', checked)
                      }
                    />
                  </div>
                </div>

                <Button onClick={saveSettings} disabled={loading} className="w-full">
                  <Shield className="w-4 h-4 mr-2" />
                  {loading ? 'Saving...' : 'Save Security Settings'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="integrations" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Third-party Integrations</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="emailNotifications">Email Notifications</Label>
                      <p className="text-sm text-muted-foreground">
                        Send email notifications for important events
                      </p>
                    </div>
                    <Switch
                      id="emailNotifications"
                      checked={settings.emailNotifications}
                      onCheckedChange={(checked) =>
                        handleSettingChange('emailNotifications', checked)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label htmlFor="smsNotifications">SMS Notifications</Label>
                      <p className="text-sm text-muted-foreground">
                        Send SMS notifications via Twilio
                      </p>
                    </div>
                    <Switch
                      id="smsNotifications"
                      checked={settings.smsNotifications}
                      onCheckedChange={(checked) =>
                        handleSettingChange('smsNotifications', checked)
                      }
                    />
                  </div>
                </div>

                <Button onClick={saveSettings} disabled={loading} className="w-full">
                  <Save className="w-4 h-4 mr-2" />
                  {loading ? 'Saving...' : 'Save Integration Settings'}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default AdminSettings;
