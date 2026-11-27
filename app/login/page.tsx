'use client';

import { useEffect, useState, useRef } from 'react';
import { useNavigate, Link } from '@/lib/navigation';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { TwoFactorVerification } from '@/components/auth/TwoFactorVerification';
import Navigation from '@/components/ui/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2 } from 'lucide-react';
import { useSecureForm } from '@/hooks/useSecureForm';
import { commonSchemas } from '@/components/security/InputValidator';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';

const Login = () => {
  const { signIn, user } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [show2FA, setShow2FA] = useState(false);
  const [twoFactorEmail, setTwoFactorEmail] = useState('');
  const [twoFactorPassword, setTwoFactorPassword] = useState('');
  const captchaRef = useRef<HCaptchaRef>(null);

  useEffect(() => {
    router.prefetch('/dashboard');
    router.prefetch('/admin/dashboard');
  }, [router]);

  const { data, errors, isSubmitting, updateField, handleSubmit } = useSecureForm({
    schema: {
      email: commonSchemas.email,
      password: [{ required: true, minLength: 1, message: 'Password is required' }],
    },
    fieldTypes: { password: 'password' },
    onSubmit: async (secureData) => {
      const { error, requires2FA } = await signIn(
        secureData.email,
        secureData.password,
        captchaToken || '',
      );
      if (requires2FA) {
        setTwoFactorEmail(secureData.email);
        setTwoFactorPassword(secureData.password);
        setShow2FA(true);
        return;
      }
      captchaRef.current?.resetCaptcha?.();
      setCaptchaToken(null);
      if (error) {
        // Error toast already handled in useAuth
        return;
      }
      setIsRedirecting(true);
      navigate('/dashboard');
    },
  });

  const handle2FAVerified = async (code: string, verifiedCaptchaToken: string) => {
    if (!twoFactorEmail || !twoFactorPassword) {
      throw new Error('Your login session expired. Please sign in again.');
    }
    const tokenFor2FA = verifiedCaptchaToken || captchaToken || '';
    const { error } = await signIn(twoFactorEmail, twoFactorPassword, tokenFor2FA, code);
    if (error) {
      throw error;
    }
    setShow2FA(false);
    setTwoFactorEmail('');
    setTwoFactorPassword('');
    setCaptchaToken(null);
    setIsRedirecting(true);
    navigate('/dashboard');
  };

  const handle2FACancel = () => {
    setShow2FA(false);
    setTwoFactorEmail('');
    setTwoFactorPassword('');
    captchaRef.current?.resetCaptcha?.();
    setCaptchaToken(null);
  };

  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  if (isRedirecting || user) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <div className="container mx-auto px-4 py-20">
          <div className="mx-auto w-full max-w-4xl space-y-6">
            <div className="flex items-center gap-3 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Signing you in...</span>
            </div>
            <Skeleton className="h-10 w-52" />
            <Skeleton className="h-48 w-full" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (show2FA) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <div className="container mx-auto px-4 py-20">
          <TwoFactorVerification
            email={twoFactorEmail}
            onVerified={handle2FAVerified}
            onCancel={handle2FACancel}
            initialCaptchaToken={captchaToken}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <div className="flex items-center justify-center py-20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
              Welcome Back
            </h1>
            <p className="text-center text-muted-foreground">Sign in to your account to continue</p>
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
                  autoComplete="new-password"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-lpignore="true"
                  value={data.password || ''}
                  onChange={(e) => updateField('password', e.target.value)}
                  placeholder="Enter your password"
                  required
                />
                {errors.password && <p className="text-sm text-destructive">{errors.password}</p>}
              </div>
              <div className="text-right">
                <Link to="/forgot-password" className="text-sm text-primary hover:underline">
                  Forgot password?
                </Link>
              </div>
              <HCaptcha onVerify={setCaptchaToken} ref={captchaRef} />
              <Button type="submit" className="w-full" disabled={isSubmitting || !captchaToken}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Sign In
              </Button>
            </form>
            <div className="mt-4">
              <p className="text-center text-sm">
                Don't have an account?{' '}
                <Link to="/signup" className="text-primary hover:underline">
                  Sign up
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Login;

