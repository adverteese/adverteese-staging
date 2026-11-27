import { useRef, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Shield, Key } from 'lucide-react';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';

interface TwoFactorVerificationProps {
  email: string;
  onVerified: (code: string, captchaToken: string) => Promise<void> | void;
  onCancel: () => void;
  initialCaptchaToken?: string | null;
}

export function TwoFactorVerification({
  email,
  onVerified,
  onCancel,
  initialCaptchaToken,
}: TwoFactorVerificationProps) {
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<HCaptchaRef>(null);
  const resolvedCaptchaToken = captchaToken || initialCaptchaToken || '';

  const handleSubmit = async (codeToVerify: string) => {
    if (!codeToVerify.trim()) {
      setError('Please enter a verification code');
      return;
    }
    if (!resolvedCaptchaToken) {
      setError('Please complete the captcha');
      return;
    }

    try {
      setLoading(true);
      setError('');
      await onVerified(codeToVerify, resolvedCaptchaToken);
      captchaRef.current?.resetCaptcha?.();
      setCaptchaToken(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Verification failed';
      setError(message);
      captchaRef.current?.resetCaptcha?.();
      setCaptchaToken(null);
    } finally {
      setLoading(false);
    }
  };

  const handleCodeSubmit = () => {
    handleSubmit(code);
  };

  const handleBackupCodeSubmit = () => {
    handleSubmit(backupCode);
  };

  return (
    <Card className="w-full max-w-md mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Two-Factor Authentication
        </CardTitle>
        <CardDescription>Enter the authentication code for {email} to continue</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="authenticator" className="space-y-4">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="authenticator">Authenticator</TabsTrigger>
            <TabsTrigger value="backup">Backup Code</TabsTrigger>
          </TabsList>

          <TabsContent value="authenticator" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="auth-code">Authentication Code</Label>
              <Input
                id="auth-code"
                type="text"
                placeholder="Enter 6-digit code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                maxLength={6}
                className="text-center text-lg tracking-wider"
              />
              <p className="text-xs text-muted-foreground">
                Enter the 6-digit code from your authenticator app
              </p>
            </div>

            <Button
              onClick={handleCodeSubmit}
              disabled={loading || code.length !== 6 || !resolvedCaptchaToken}
              className="w-full"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                'Verify'
              )}
            </Button>
          </TabsContent>

          <TabsContent value="backup" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="backup-code" className="flex items-center gap-2">
                <Key className="h-4 w-4" />
                Backup Code
              </Label>
              <Input
                id="backup-code"
                type="text"
                placeholder="xxxx-xxxx"
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value)}
                className="text-center"
              />
              <p className="text-xs text-muted-foreground">Enter one of your backup codes</p>
            </div>

            <Button
              onClick={handleBackupCodeSubmit}
              disabled={loading || !backupCode.trim() || !resolvedCaptchaToken}
              className="w-full"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                'Verify'
              )}
            </Button>
          </TabsContent>
        </Tabs>

        <div className="mt-4">
          <HCaptcha
            ref={captchaRef}
            onVerify={(token: string) => setCaptchaToken(token)}
            onExpire={() => {
              captchaRef.current?.resetCaptcha?.();
              setCaptchaToken(null);
            }}
          />
        </div>

        {error && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="flex justify-center mt-6">
          <Button variant="link" onClick={onCancel}>
            Back to Sign In
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
