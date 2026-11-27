'use client';

import Navigation from '@/components/ui/navigation';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { useSecureForm } from '@/hooks/useSecureForm';
import { commonSchemas } from '@/components/security/InputValidator';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

const ForgotPassword = () => {
  const { data, errors, isSubmitting, updateField, handleSubmit } = useSecureForm({
    schema: {
      email: commonSchemas.email,
    },
    initialData: { email: '' },
    onSubmit: async (secureData) => {
      const redirectTo = `${window.location.origin}/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(secureData.email, { redirectTo });

      if (!error) {
        toast.success('Password reset email sent! Check your inbox.');
        return;
      }

      // Fallback: if Supabase built-in mailer fails (e.g., SMTP not configured),
      // attempt to generate and send a recovery email via Edge Function + Resend.
      try {
        const { error: fnError } = await supabase.functions.invoke('send-password-recovery-email', {
          body: {
            email: secureData.email,
            redirectTo,
          },
        });
        if (fnError) {
          toast.error(fnError.message || error.message);
        } else {
          toast.success('Password reset email sent! Check your inbox.');
        }
      } catch (invokeErr: unknown) {
        const message =
          invokeErr instanceof Error
            ? invokeErr.message
            : error?.message || 'Failed to send recovery email';
        toast.error(message);
      }
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <Navigation />
      <div className="flex items-center justify-center py-20">
        <Card className="w-full max-w-md">
          <CardHeader>
            <h1 className="text-2xl font-semibold leading-none tracking-tight text-center">
              Reset Password
            </h1>
            <p className="text-center text-muted-foreground">
              Enter your email to receive a reset link
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
              <Button type="submit" className="w-full" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Send Reset Link
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ForgotPassword;
