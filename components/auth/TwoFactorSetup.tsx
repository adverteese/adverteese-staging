import Image from 'next/image';
import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, Shield, Copy, CheckCircle, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import QRCode from 'qrcode';

interface TwoFactorSetupProps {
  onComplete?: () => void;
}

interface ApiError {
  message: string;
}

export function TwoFactorSetup({ onComplete }: TwoFactorSetupProps) {
  const { user, userProfile } = useAuth();
  const [step, setStep] = useState<'setup' | 'verify' | 'backup' | 'complete'>('setup');
  const [loading, setLoading] = useState(false);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const isEnabled = userProfile?.two_factor_enabled || false;

  useEffect(() => {
    if (isEnabled) {
      setStep('complete');
    }
  }, [isEnabled]);

  const generateQRCode = async () => {
    if (!user) return;

    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: { action: 'generate' },
      });

      if (error) throw error;

      setSecret(data.secret);

      // Generate QR code
      const qrCodeDataUrl = await QRCode.toDataURL(data.qrcode);
      setQrCodeUrl(qrCodeDataUrl);

      setStep('verify');
    } catch (error: unknown) {
      const { message } = error as ApiError;
      console.error('Error generating 2FA setup:', message);
      toast.error('Failed to generate 2FA setup');
    } finally {
      setLoading(false);
    }
  };

  const verifySetup = async () => {
    if (!verificationCode.trim()) {
      toast.error('Please enter the verification code');
      return;
    }

    try {
      setLoading(true);

      const { data, error } = await supabase.functions.invoke('setup-2fa', {
        body: {
          action: 'enable',
          code: verificationCode,
        },
      });

      if (error) throw error;

      if (data.success) {
        setBackupCodes(data.backupCodes);
        setStep('backup');
        toast.success('2FA has been enabled successfully!');
      } else {
        toast.error('Invalid verification code');
      }
    } catch (error: unknown) {
      const { message } = error as ApiError;
      console.error('Error verifying 2FA:', message);
      toast.error('Failed to verify 2FA code');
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
        toast.success('2FA has been disabled');
        window.location.reload(); // Refresh to update profile
      }
    } catch (error: unknown) {
      const { message } = error as ApiError;
      console.error('Error disabling 2FA:', message);
      toast.error('Failed to disable 2FA');
    } finally {
      setLoading(false);
    }
  };

  const copyBackupCodes = () => {
    const codesText = backupCodes.join('\n');
    navigator.clipboard.writeText(codesText);
    setCopiedCodes(true);
    toast.success('Backup codes copied to clipboard');
  };

  const finishSetup = () => {
    setStep('complete');
    onComplete?.();
  };

  if (step === 'complete' && isEnabled) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-success" />
            Two-Factor Authentication
          </CardTitle>
          <CardDescription>Your account is protected with 2FA</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Badge variant="default" className="bg-success/10 text-success">
                Enabled
              </Badge>
              <p className="text-sm text-muted-foreground mt-1">
                Your account is secured with two-factor authentication
              </p>
            </div>
            <Button variant="outline" onClick={disable2FA} disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Disabling...
                </>
              ) : (
                'Disable 2FA'
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (step === 'setup') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Two-Factor Authentication
          </CardTitle>
          <CardDescription>Add an extra layer of security to your account</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <h4 className="font-medium">How it works:</h4>
            <ul className="text-sm text-muted-foreground space-y-1">
              <li>• Download an authenticator app (Google Authenticator, Authy, etc.)</li>
              <li>• Scan the QR code to add your account</li>
              <li>• Enter the 6-digit code when logging in</li>
            </ul>
          </div>

          <Button onClick={generateQRCode} disabled={loading} className="w-full">
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Setting up...
              </>
            ) : (
              'Set up 2FA'
            )}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (step === 'verify') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Verify Your Setup</CardTitle>
          <CardDescription>
            Scan the QR code with your authenticator app and enter the verification code
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex flex-col items-center space-y-4">
            {qrCodeUrl && (
              <Image unoptimized width={1200} height={800}
                src={qrCodeUrl}
                alt="2FA QR Code"
                className="border rounded-lg p-4 bg-background"
              />
            )}

            <div className="text-center">
              <p className="text-sm text-muted-foreground mb-2">
                Can't scan? Enter this code manually:
              </p>
              <code className="text-xs bg-muted px-2 py-1 rounded break-all">{secret}</code>
            </div>
          </div>

          <Separator />

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="verification-code">Verification Code</Label>
              <Input
                id="verification-code"
                type="text"
                placeholder="Enter 6-digit code"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
              />
            </div>

            <Button
              onClick={verifySetup}
              disabled={loading || verificationCode.length !== 6}
              className="w-full"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                'Verify & Enable'
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (step === 'backup') {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-success" />
            Save Your Backup Codes
          </CardTitle>
          <CardDescription>
            Store these codes safely. You can use them to access your account if you lose your
            authenticator device.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Each backup code can only be used once. Store them in a secure location.
            </AlertDescription>
          </Alert>

          <div className="bg-muted p-4 rounded-lg">
            <div className="grid grid-cols-2 gap-2 text-sm font-mono">
              {backupCodes.map((code, index) => (
                <div key={index} className="p-2 bg-background rounded border">
                  {code}
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <Button onClick={copyBackupCodes} variant="outline" className="flex-1">
              <Copy className="mr-2 h-4 w-4" />
              {copiedCodes ? 'Copied!' : 'Copy Codes'}
            </Button>

            <Button onClick={finishSetup} className="flex-1" disabled={!copiedCodes}>
              I've Saved My Codes
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return null;
}

