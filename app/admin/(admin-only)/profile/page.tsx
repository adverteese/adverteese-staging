'use client';

import { useAuth } from '@/hooks/useAuth';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { User, Mail, Shield, Crown, Clock } from 'lucide-react';

const AdminProfile = () => {
  const { user, userProfile } = useAuth();

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'admin':
        return <Crown className="w-4 h-4 text-primary" />;
      case 'sub_admin':
        return <Shield className="w-4 h-4 text-primary" />;
      default:
        return <User className="w-4 h-4 text-primary" />;
    }
  };

  const getRoleVariant = (role: string) => {
    switch (role) {
      case 'admin':
        return 'default';
      case 'sub_admin':
        return 'secondary';
      default:
        return 'outline';
    }
  };

  return (
    <DashboardLayout title="Admin Profile" subtitle="View your admin account information">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Profile Information - Read Only */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <User className="w-5 h-5" />
              <span>Admin Information</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center space-x-4">
              <Avatar className="w-16 h-16">
                <AvatarImage src={userProfile?.avatar_url} />
                <AvatarFallback className="bg-primary text-primary-foreground text-lg">
                  {userProfile?.first_name?.[0]}
                  {userProfile?.last_name?.[0]}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">
                  {userProfile?.first_name && userProfile?.last_name
                    ? `${userProfile.first_name} ${userProfile.last_name}`
                    : 'Admin User'}
                </h3>
                <p className="text-muted-foreground">{user?.email}</p>
                <Badge
                  variant={getRoleVariant(userProfile?.role ?? 'user')}
                  className="flex items-center gap-1 w-fit"
                >
                  {getRoleIcon(userProfile?.role ?? 'user')}
                  {userProfile?.role}
                </Badge>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t">
              <div className="flex items-center space-x-3">
                <Mail className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Email Address</p>
                  <p className="text-sm text-muted-foreground">{user?.email}</p>
                </div>
              </div>
              <div className="flex items-center space-x-3">
                <Clock className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Member Since</p>
                  <p className="text-sm text-muted-foreground">
                    {userProfile?.created_at
                      ? new Date(userProfile.created_at).toLocaleDateString()
                      : 'Unknown'}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* System Access Notice */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Shield className="w-5 h-5" />
              <span>Account Management</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center py-8 space-y-3">
              <div className="w-12 h-12 mx-auto bg-muted rounded-full flex items-center justify-center">
                <User className="w-6 h-6 text-muted-foreground" />
              </div>
              <h3 className="font-medium">Personal Account Preferences</h3>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Account settings, profile updates, and security preferences must be managed through
                your personal dashboard. Contact the system administrator for account-related
                changes.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default AdminProfile;
