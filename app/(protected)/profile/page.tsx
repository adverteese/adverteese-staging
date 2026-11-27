'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useSecureForm } from '@/hooks/useSecureForm';
import { User, Save, Camera, Key, Shield } from 'lucide-react';
import { ProfilePictureUpload } from '@/components/ui/ProfilePictureUpload';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { PasswordStrengthIndicator } from '@/components/security/PasswordStrengthIndicator';
import { usePasswordStrength } from '@/hooks/usePasswordStrength';
import { commonSchemas } from '@/components/security/InputValidator';

const Profile = () => {
  const { user, userProfile, updateProfile } = useAuth();
  const { toast } = useToast();
  const { strength, checkStrength } = usePasswordStrength();
  const [loading, setLoading] = useState(false);
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    first_name: userProfile?.first_name || '',
    last_name: userProfile?.last_name || '',
    avatar_url: userProfile?.avatar_url || '',
  });
  const passwordForm = useSecureForm({
    schema: {
      newPassword: commonSchemas.password,
      confirmPassword: [{ required: true, message: 'Please confirm your password' }],
    },
    initialData: { newPassword: '', confirmPassword: '' },
    fieldTypes: { newPassword: 'password', confirmPassword: 'password' },
    onSubmit: async (secureData) => {
      if (secureData.newPassword !== secureData.confirmPassword) {
        toast({
          title: 'Error',
          description: "New passwords don't match",
          variant: 'destructive',
        });
        return;
      }

      try {
        setLoading(true);
        const { error } = await supabase.auth.updateUser({
          password: secureData.newPassword,
        });

        if (error) throw error;

        toast({
          title: 'Success',
          description: 'Password updated successfully',
        });

        passwordForm.reset();
        checkStrength('');
        setIsPasswordDialogOpen(false);
      } catch (error) {
        console.error('Error updating password:', error);
        toast({
          title: 'Error',
          description: 'Failed to update password',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    },
  });

  useEffect(() => {
    if (userProfile) {
      setFormData({
        first_name: userProfile.first_name || '',
        last_name: userProfile.last_name || '',
        avatar_url: userProfile.avatar_url || '',
      });
    }
  }, [userProfile]);

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    // Validation
    if (!formData.first_name.trim()) {
      toast({
        title: 'Validation Error',
        description: 'First name cannot be empty',
        variant: 'destructive',
      });
      setLoading(false);
      return;
    }

    try {
      const { error } = await updateProfile(formData);
      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Profile updated successfully',
      });
    } catch (error) {
      console.error('Error updating profile:', error);
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to update profile',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpdate = (url: string) => {
    setFormData({ ...formData, avatar_url: url });
  };

  return (
    <DashboardLayout title="My Profile" subtitle="Manage your account settings and preferences">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Profile Picture Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Camera className="w-5 h-5" />
              <span>Profile Picture</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ProfilePictureUpload
              currentAvatarUrl={formData.avatar_url}
              onAvatarUpdate={handleAvatarUpdate}
              firstName={formData.first_name}
              lastName={formData.last_name}
            />
          </CardContent>
        </Card>

        {/* Personal Information */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <User className="w-5 h-5" />
              <span>Personal Information</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleProfileUpdate} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="first_name">First Name</Label>
                  <Input
                    id="first_name"
                    value={formData.first_name}
                    onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                    placeholder="Enter first name"
                  />
                </div>
                <div>
                  <Label htmlFor="last_name">Last Name</Label>
                  <Input
                    id="last_name"
                    value={formData.last_name}
                    onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                    placeholder="Enter last name"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  value={user?.email || ''}
                  disabled
                  className="bg-muted"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Email cannot be changed. Contact support if needed.
                </p>
              </div>

              {userProfile?.role && userProfile.role !== 'user' && (
                <div>
                  <Label>Account Type</Label>
                  <div className="flex items-center space-x-2 mt-1">
                    <Shield className="w-4 h-4 text-primary" />
                    <span className="px-2 py-1 bg-primary/10 text-primary rounded-md text-sm font-medium">
                      {userProfile.role === 'admin'
                        ? 'Administrator'
                        : userProfile.role === 'sub_admin'
                          ? 'Sub Administrator'
                          : 'User'}
                    </span>
                  </div>
                </div>
              )}

              <Button type="submit" disabled={loading} className="w-full">
                <Save className="w-4 h-4 mr-2" />
                {loading ? 'Saving...' : 'Save Changes'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Account Security */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Key className="w-5 h-5" />
              <span>Account Security</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <h4 className="font-medium">Password</h4>
                <p className="text-sm text-muted-foreground">
                  Keep your account secure with a strong password
                </p>
              </div>
              <Dialog open={isPasswordDialogOpen} onOpenChange={setIsPasswordDialogOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline">Change Password</Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Change Password</DialogTitle>
                    <DialogDescription>
                      Enter your new password below. Make sure it's strong and secure.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={passwordForm.handleSubmit} className="space-y-4">
                    <div>
                      <Label htmlFor="new-password">New Password</Label>
                      <Input
                        id="new-password"
                        type="password"
                        value={passwordForm.data.newPassword || ''}
                        onChange={(e) => {
                          const value = e.target.value;
                          passwordForm.updateField('newPassword', value);
                          checkStrength(value);
                        }}
                        placeholder="Enter new password"
                      />
                      {passwordForm.errors.newPassword && (
                        <p className="text-xs text-destructive mt-1">
                          {passwordForm.errors.newPassword}
                        </p>
                      )}
                      <PasswordStrengthIndicator
                        strength={strength}
                        password={passwordForm.data.newPassword}
                        className="mt-2"
                      />
                    </div>
                    <div>
                      <Label htmlFor="confirm-password">Confirm New Password</Label>
                      <Input
                        id="confirm-password"
                        type="password"
                        value={passwordForm.data.confirmPassword || ''}
                        onChange={(e) =>
                          passwordForm.updateField('confirmPassword', e.target.value)
                        }
                        placeholder="Confirm new password"
                      />
                      {passwordForm.errors.confirmPassword && (
                        <p className="text-xs text-destructive mt-1">
                          {passwordForm.errors.confirmPassword}
                        </p>
                      )}
                    </div>
                    <DialogFooter>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsPasswordDialogOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" disabled={loading}>
                        {loading ? 'Updating...' : 'Update Password'}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            <div className="p-4 border rounded-lg bg-muted/50">
              <h4 className="font-medium mb-2">Account Security Tips</h4>
              <ul className="text-sm text-muted-foreground space-y-1">
                <li>• Use a password that's at least 8 characters long</li>
                <li>• Include uppercase and lowercase letters, numbers, and symbols</li>
                <li>• Don't reuse passwords from other accounts</li>
                <li>• Consider using a password manager</li>
              </ul>
            </div>
          </CardContent>
        </Card>

        {/* Account Stats */}
        <Card>
          <CardHeader>
            <CardTitle>Account Information</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <p className="text-2xl font-bold text-primary">
                  {userProfile?.created_at
                    ? Math.floor(
                        (Date.now() - new Date(userProfile.created_at).getTime()) /
                          (1000 * 60 * 60 * 24),
                      )
                    : 0}
                </p>
                <p className="text-sm text-muted-foreground">Days Since Joining</p>
              </div>
              <div className="text-center p-4 bg-muted/50 rounded-lg">
                <p className="text-2xl font-bold text-primary">
                  {userProfile?.updated_at
                    ? Math.floor(
                        (Date.now() - new Date(userProfile.updated_at).getTime()) /
                          (1000 * 60 * 60 * 24),
                      )
                    : 0}
                </p>
                <p className="text-sm text-muted-foreground">Days Since Last Update</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Profile;
