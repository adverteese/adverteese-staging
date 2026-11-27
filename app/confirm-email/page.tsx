'use client';

import { useMemo, useState } from 'react';
import { useNavigate, useLocation } from '@/lib/navigation';
import Navigation from '@/components/ui/navigation';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

const ConfirmEmail = () => {
  const [code, setCode] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshAuth, verifyEmailCode } = useAuth();

  const emailFromQuery = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('email') || '';
  }, [location.search]);

  const firstNameFromQuery = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('firstName') || '';
  }, [location.search]);

  const lastNameFromQuery = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('lastName') || '';
  }, [location.search]);

  const displayName = useMemo(() => {
    return [firstNameFromQuery, lastNameFromQuery]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(' ');
  }, [firstNameFromQuery, lastNameFromQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const emailForVerification = emailFromQuery.trim().toLowerCase();

    if (!emailForVerification) {
      toast.error('Missing email. Please start verification again.');
      return;
    }

    setIsSubmitting(true);
    const { error, displayName: verifiedDisplayName } = await verifyEmailCode(
      emailForVerification,
      code,
      firstNameFromQuery,
      lastNameFromQuery,
    );
    setIsSubmitting(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    const successMessage = verifiedDisplayName || displayName
      ? `Email verified successfully, ${verifiedDisplayName || displayName}!`
      : 'Email verified successfully!';
    toast.success(successMessage);
    await refreshAuth();
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <div className="flex items-center justify-center py-20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
              Confirm Your Email
            </h1>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                id="email"
                type="email"
                value={emailFromQuery}
                placeholder="Email used for registration"
                autoComplete="email"
                readOnly
                required
              />
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Verification code"
                required
              />
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verify Email
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ConfirmEmail;

