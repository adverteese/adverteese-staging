'use client';

import Navigation from '@/components/ui/navigation';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { InputValidator, commonSchemas } from '@/components/security/InputValidator';
import { useSecureForm } from '@/hooks/useSecureForm';

const ResetPassword = () => {
  const passwordForm = useSecureForm({
    schema: {
      password: commonSchemas.password,
      confirmPassword: [{ required: true, message: 'Please confirm your password' }],
    },
    initialData: { password: '', confirmPassword: '' },
    fieldTypes: { password: 'password', confirmPassword: 'password' },
    onSubmit: async (secureData) => {
      if (secureData.password !== secureData.confirmPassword) {
        toast.error('Passwords do not match');
        return;
      }

      const { error } = await supabase.auth.updateUser({
        password: secureData.password,
      });

      if (error) {
        toast.error(error.message);
      } else {
        toast.success('Password updated successfully');

        await supabase.auth.signOut();
        InputValidator.safeInternalRedirect('/login');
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
              Set New Password
            </h1>
            <p className="text-center text-muted-foreground">Enter your new password below</p>
          </CardHeader>
          <CardContent>
            <form onSubmit={passwordForm.handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="password">New Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={passwordForm.data.password || ''}
                  onChange={(e) => passwordForm.updateField('password', e.target.value)}
                  placeholder="Enter new password"
                  required
                />
                {passwordForm.errors.password && (
                  <p className="text-sm text-destructive">{passwordForm.errors.password}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm Password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={passwordForm.data.confirmPassword || ''}
                  onChange={(e) => passwordForm.updateField('confirmPassword', e.target.value)}
                  placeholder="Confirm new password"
                  required
                />
                {passwordForm.errors.confirmPassword && (
                  <p className="text-sm text-destructive">{passwordForm.errors.confirmPassword}</p>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={passwordForm.isSubmitting}>
                {passwordForm.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Update Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ResetPassword;
