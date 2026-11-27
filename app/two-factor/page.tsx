'use client';

import { useRef, useState } from 'react';
import { useNavigate } from '@/lib/navigation';
import { useAuth } from '@/hooks/useAuth';
import Navigation from '@/components/ui/navigation';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useSecureForm } from '@/hooks/useSecureForm';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';

const TwoFactor = () => {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const captchaRef = useRef<HCaptchaRef>(null);

  const { data, errors, isSubmitting, updateField, handleSubmit } = useSecureForm({
    schema: {
      email: [{ required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email' }],
      password: [{ required: true, minLength: 1, message: 'Password is required' }],
      code: [
        {
          required: true,
          pattern: /^\d{6}$/,
          message: 'Please enter a valid 6-digit code',
        },
      ],
    },
    fieldTypes: { password: 'password' },
    onSubmit: async (secureData) => {
      const { error, requires2FA } = await signIn(
        secureData.email,
        secureData.password,
        captchaToken || '',
        secureData.code,
      );
      captchaRef.current?.resetCaptcha?.();
      setCaptchaToken(null);
      if (requires2FA) {
        return;
      }
      if (error) {
        return;
      }
      navigate('/dashboard');
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <div className="flex items-center justify-center py-20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
              Two-Factor Authentication
            </h1>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={data.email || ''}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="Enter your email"
                  required
                />
                {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={data.password || ''}
                  onChange={(e) => updateField('password', e.target.value)}
                  placeholder="Enter your password"
                  required
                />
                {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="code">Authentication Code</Label>
                <Input
                  id="code"
                  type="text"
                  value={data.code || ''}
                  onChange={(e) =>
                    updateField('code', e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="Enter 6-digit code"
                  required
                  className="text-center tracking-widest"
                />
                {errors.code && <p className="text-sm text-destructive">{errors.code}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={isSubmitting || !captchaToken}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verify
              </Button>
              <HCaptcha
                ref={captchaRef}
                onVerify={(token: string) => setCaptchaToken(token)}
                onExpire={() => {
                  captchaRef.current?.resetCaptcha?.();
                  setCaptchaToken(null);
                }}
              />
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default TwoFactor;

