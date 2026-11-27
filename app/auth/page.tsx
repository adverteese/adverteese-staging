'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useNavigate, Link, useSearchParams } from '@/lib/navigation';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSecureForm } from '@/hooks/useSecureForm';
import { usePasswordStrength } from '@/hooks/usePasswordStrength';
import { useAccountSecurity } from '@/hooks/useAccountSecurity';
import { PasswordStrengthIndicator } from '@/components/security/PasswordStrengthIndicator';
import { RateLimiter } from '@/components/security/RateLimiter';
import { commonSchemas } from '@/components/security/InputValidator';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';
import { TwoFactorVerification } from '@/components/auth/TwoFactorVerification';
import Navigation from '@/components/ui/navigation';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Mail, Lock, User, Eye, EyeOff } from 'lucide-react';
import { toast } from 'sonner';

function AuthContent() {
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [show2FA, setShow2FA] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginToken, setLoginToken] = useState('');
  const [signupToken, setSignupToken] = useState('');
  const loginCaptchaRef = useRef<HCaptchaRef>(null);
  const signupCaptchaRef = useRef<HCaptchaRef>(null);
  const { signIn, signUp, user } = useAuth();
  const navigate = useNavigate();
  const router = useRouter();
  const [searchParams] = useSearchParams();
  const [isRedirecting, setIsRedirecting] = useState(false);
  const { strength, checkStrength } = usePasswordStrength();
  const { isAccountLocked, recordFailedAttempt, recordSuccessfulLogin, getRemainingLockTime } =
    useAccountSecurity();

  useEffect(() => {
    router.prefetch('/dashboard');
    router.prefetch('/admin/dashboard');
  }, [router]);

  // Enhanced form validation for login
  const loginForm = useSecureForm({
    schema: {
      email: commonSchemas.email,
      password: [{ required: true, message: 'Password is required' }],
    },
    fieldTypes: { password: 'password' },
    onSubmit: async (data) => {
      if (!RateLimiter.checkLimit(data.email, 'auth')) {
        return;
      }

      if (!loginToken) {
        toast.error('Please complete the captcha');
        loginCaptchaRef.current?.resetCaptcha?.();
        setLoginToken('');
        return;
      }

      if (isAccountLocked(data.email)) {
        const remaining = Math.ceil(getRemainingLockTime(data.email) / 1000 / 60);
        toast.error(`Account locked for ${remaining} more minutes`);
        return;
      }

      const { error, requires2FA } = await signIn(data.email, data.password, loginToken);
      if (requires2FA) {
        setLoginEmail(data.email);
        setLoginPassword(data.password);
        setShow2FA(true);
        return;
      }

      loginCaptchaRef.current?.resetCaptcha?.();
      setLoginToken('');

      if (error) {
        recordFailedAttempt(data.email);
      } else {
        recordSuccessfulLogin(data.email);
        setIsRedirecting(true);
        navigate('/dashboard');
        // Success toast is handled in useAuth to prevent duplicates
      }
    },
  });

  // Enhanced form validation for signup with password strength
  const signupForm = useSecureForm({
    schema: {
      email: commonSchemas.email,
      password: [
        ...commonSchemas.password,
        {
          custom: (value: string) => checkStrength(value).isStrong,
          message: 'Password must be strong (score 3+ with good complexity)',
        },
      ],
      firstName: commonSchemas.name,
      lastName: commonSchemas.name,
    },
    fieldTypes: { password: 'password' },
    onSubmit: async (data) => {
      if (!RateLimiter.checkLimit(data.email, 'auth')) {
        return;
      }

      if (!signupToken) {
        toast.error('Please complete the captcha');
        signupCaptchaRef.current?.resetCaptcha?.();
        setSignupToken('');
        return;
      }

      const passwordStrength = checkStrength(data.password);
      if (!passwordStrength.isStrong) {
        toast.error('Please choose a stronger password');
        return;
      }

      const { error } = await signUp(
        data.email,
        data.password,
        data.firstName,
        data.lastName,
        signupToken,
      );
      signupCaptchaRef.current?.resetCaptcha?.();
      setSignupToken('');
      if (!error) {
        const params = new URLSearchParams({
          email: data.email.trim().toLowerCase(),
          ...(data.firstName?.trim() ? { firstName: data.firstName.trim() } : {}),
          ...(data.lastName?.trim() ? { lastName: data.lastName.trim() } : {}),
        });
        navigate(`/confirm-email?${params.toString()}`);
        // Success toast is handled in useAuth to prevent duplicates
      }
    },
  });

  // Redirect if already logged in
  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  useEffect(() => {
    const tab = searchParams.get('tab');
    setIsLogin(tab !== 'signup');
  }, [searchParams]);

  // Handle password strength checking for signup
  const handlePasswordChange = (value: string) => {
    if (isLogin) {
      loginForm.updateField('password', value);
    } else {
      signupForm.updateField('password', value);
      checkStrength(value);
    }
  };

  const handle2FAVerified = async (code: string, captchaToken: string) => {
    if (!loginEmail || !loginPassword) {
      throw new Error('Your login session expired. Please sign in again.');
    }
    const tokenFor2FA = captchaToken || loginToken;
    const { error } = await signIn(loginEmail, loginPassword, tokenFor2FA, code);
    if (error) {
      recordFailedAttempt(loginEmail);
      throw error;
    }
    recordSuccessfulLogin(loginEmail);
    setShow2FA(false);
    setLoginPassword('');
    setIsRedirecting(true);
    navigate('/dashboard');
    // Success toast is handled in useAuth to prevent duplicates
    // The auth state will update automatically and redirect
  };

  const handle2FACancel = () => {
    setShow2FA(false);
    setLoginEmail('');
    setLoginPassword('');
    loginCaptchaRef.current?.resetCaptcha?.();
    setLoginToken('');
  };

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
            email={loginEmail}
            onVerified={handle2FAVerified}
            onCancel={handle2FACancel}
            initialCaptchaToken={loginToken}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      <div className="container mx-auto px-4 py-20">
        <div className="max-w-md mx-auto">
          <Tabs
            value={isLogin ? 'signin' : 'signup'}
            onValueChange={(value) => {
              setIsLogin(value === 'signin');
            }}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign In</TabsTrigger>
              <TabsTrigger value="signup">Sign Up</TabsTrigger>
            </TabsList>

            <TabsContent value="signin">
              <Card>
                <CardHeader>
                  <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
                    Welcome Back
                  </h1>
                  <CardDescription className="text-center">
                    Sign in to your Adverteese account
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(event: FormEvent<HTMLFormElement>) => loginForm.handleSubmit(event)}
                    className="space-y-4"
                  >
                    <div className="space-y-2">
                      <Label htmlFor="login-email">Email</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="login-email"
                          type="email"
                          placeholder="Enter your email"
                          value={loginForm.data.email || ''}
                          onChange={(event: ChangeEvent<HTMLInputElement>) =>
                            loginForm.updateField('email', event.target.value)
                          }
                          className="pl-10"
                          required
                        />
                        {loginForm.errors.email && (
                          <p className="text-xs text-destructive mt-1">{loginForm.errors.email}</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="login-password">Password</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          data-lpignore="true"
                          placeholder="Enter your password"
                          value={loginForm.data.password || ''}
                          onChange={(event: ChangeEvent<HTMLInputElement>) =>
                            handlePasswordChange(event.target.value)
                          }
                          className="pl-10 pr-10"
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </div>
                      {loginForm.errors.password && (
                        <p className="text-xs text-destructive mt-1">{loginForm.errors.password}</p>
                      )}
                    </div>

                    <div className="text-right">
                      <Link to="/forgot-password" className="text-sm text-primary hover:underline">
                        Forgot password?
                      </Link>
                    </div>

                    <HCaptcha
                      onVerify={(token: string) => setLoginToken(token)}
                      onExpire={() => {
                        loginCaptchaRef.current?.resetCaptcha?.();
                        setLoginToken('');
                      }}
                      ref={loginCaptchaRef}
                    />

                    <Button type="submit" className="w-full" disabled={loginForm.isSubmitting}>
                      {loginForm.isSubmitting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Signing in...
                        </>
                      ) : (
                        'Sign In'
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="signup">
              <Card>
                <CardHeader>
                  <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
                    Create Account
                  </h1>
                  <CardDescription className="text-center">
                    Join Adverteese and start creating powerful ads
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form
                    onSubmit={(event: FormEvent<HTMLFormElement>) => signupForm.handleSubmit(event)}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="firstName">First Name</Label>
                        <div className="relative">
                          <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                          <Input
                            id="firstName"
                            type="text"
                            placeholder="First name"
                            value={signupForm.data.firstName || ''}
                            onChange={(event: ChangeEvent<HTMLInputElement>) =>
                              signupForm.updateField('firstName', event.target.value)
                            }
                            className="pl-10"
                            required
                          />
                          {signupForm.errors.firstName && (
                            <p className="text-xs text-destructive mt-1">
                              {signupForm.errors.firstName}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="lastName">Last Name</Label>
                        <div className="relative">
                          <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                          <Input
                            id="lastName"
                            type="text"
                            placeholder="Last name"
                            value={signupForm.data.lastName || ''}
                            onChange={(event: ChangeEvent<HTMLInputElement>) =>
                              signupForm.updateField('lastName', event.target.value)
                            }
                            className="pl-10"
                            required
                          />
                          {signupForm.errors.lastName && (
                            <p className="text-xs text-destructive mt-1">
                              {signupForm.errors.lastName}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="signup-email">Email</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="signup-email"
                          type="email"
                          placeholder="Enter your email"
                          value={signupForm.data.email || ''}
                          onChange={(event: ChangeEvent<HTMLInputElement>) =>
                            signupForm.updateField('email', event.target.value)
                          }
                          className="pl-10"
                          required
                        />
                        {signupForm.errors.email && (
                          <p className="text-xs text-destructive mt-1">{signupForm.errors.email}</p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="signup-password">Password</Label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="signup-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          data-lpignore="true"
                          placeholder="Create a strong password"
                          value={signupForm.data.password || ''}
                          onChange={(event: ChangeEvent<HTMLInputElement>) =>
                            handlePasswordChange(event.target.value)
                          }
                          className="pl-10 pr-10"
                          required
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <Eye className="h-4 w-4 text-muted-foreground" />
                          )}
                        </Button>
                      </div>
                      {signupForm.errors.password && (
                        <p className="text-xs text-destructive mt-1">
                          {signupForm.errors.password}
                        </p>
                      )}
                      <PasswordStrengthIndicator
                        strength={strength}
                        password={signupForm.data.password || ''}
                      />
                    </div>

                    <HCaptcha
                      onVerify={(token: string) => setSignupToken(token)}
                      onExpire={() => {
                        signupCaptchaRef.current?.resetCaptcha?.();
                        setSignupToken('');
                      }}
                      ref={signupCaptchaRef}
                    />

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={
                        signupForm.isSubmitting ||
                        (!!signupForm.data.password && !strength.isStrong)
                      }
                    >
                      {signupForm.isSubmitting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Creating account...
                        </>
                      ) : (
                        'Create Account'
                      )}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

export default function Auth() {
  return (
    <Suspense fallback={null}>
      <AuthContent />
    </Suspense>
  );
}

