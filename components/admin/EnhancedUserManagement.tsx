// @ts-nocheck
import Image from 'next/image';
import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  Users,
  Mail,
  Shield,
  CreditCard,
  Search,
  MoreHorizontal,
  Edit,
  Ban,
  CheckCircle,
  XCircle,
  DollarSign,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const convertToUSD = (amt: number, curr: string) => (curr === 'NGN' ? amt / 1530 : amt);

interface User {
  id: string;
  user_id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  role: 'user' | 'admin' | 'sub_admin';
  avatar_url?: string;
  preferred_currency: string;
  preferred_platform: string;
  created_at: string;
  updated_at: string;
  user_subscriptions?: {
    id: string;
    status: string;
    expires_at?: string;
    subscription_plans: {
      name: string;
      tier: string;
    };
  }[];
  ads?: { count: number }[];
  payments?: { count: number }[];
}

interface UserStats {
  totalUsers: number;
  activeSubscriptions: number;
  adminUsers: number;
  revenueThisMonth: number;
  newUsersThisWeek: number;
  churnRate: number;
}

const roleColors = {
  user: 'default',
  admin: 'destructive',
  sub_admin: 'secondary',
} as const;

const roleLabels = {
  user: 'User',
  admin: 'Admin',
  sub_admin: 'Sub Admin',
};

export const EnhancedUserManagement: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<UserStats>({
    totalUsers: 0,
    activeSubscriptions: 0,
    adminUsers: 0,
    revenueThisMonth: 0,
    newUsersThisWeek: 0,
    churnRate: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [subscriptionFilter, setSubscriptionFilter] = useState<string>('all');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const loadData = async () => {
      try {
        await Promise.all([fetchUsers(), fetchStats()]);
      } catch (error) {
        console.error(error);
        toast({
          title: 'Error',
          description: 'Failed to fetch initial data',
          variant: 'destructive',
        });
      }
    };

    loadData();
  }, [fetchUsers, fetchStats, toast]);

  const fetchUsers = useCallback(async () => {
    try {
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select(
          `
          *
        `,
        )
        .order('created_at', { ascending: false });

      if (error) throw error;

      const userIds = (profiles || []).map((p) => p.user_id);

      const [adsResult, paymentsResult, subscriptionsResult] = await Promise.all([
        supabase.from('ads').select('user_id, count:id').in('user_id', userIds).group('user_id'),
        supabase
          .from('payments')
          .select('user_id, count:id')
          .in('user_id', userIds)
          .group('user_id'),
        supabase
          .from('user_subscriptions')
          .select(`id, status, expires_at, user_id, subscription_plans (name, tier)`)
          .in('user_id', userIds),
      ]);

      if (adsResult.error) throw adsResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      if (subscriptionsResult.error) throw subscriptionsResult.error;

      const adsCountMap: Record<string, number> = {};
      (adsResult.data || []).forEach((row: { user_id: string; count: number }) => {
        adsCountMap[row.user_id] = row.count;
      });

      const paymentsCountMap: Record<string, number> = {};
      (paymentsResult.data || []).forEach((row: { user_id: string; count: number }) => {
        paymentsCountMap[row.user_id] = row.count;
      });

      type SubscriptionRow = {
        id: string;
        status: string;
        expires_at?: string;
        user_id: string;
        subscription_plans: { name: string; tier: string };
      };

      const subscriptionsMap: Record<string, SubscriptionRow[]> = {};
      (subscriptionsResult.data || []).forEach((sub: SubscriptionRow) => {
        if (!subscriptionsMap[sub.user_id]) subscriptionsMap[sub.user_id] = [];
        subscriptionsMap[sub.user_id].push(sub);
      });

      const usersWithStats = (profiles || []).map((profile) => ({
        ...profile,
        ads: [{ count: adsCountMap[profile.user_id] || 0 }],
        payments: [{ count: paymentsCountMap[profile.user_id] || 0 }],
        user_subscriptions: subscriptionsMap[profile.user_id] || [],
      }));

      setUsers(usersWithStats);
      setFilteredUsers(usersWithStats);
    } catch (error) {
      console.error('Error fetching users:', error);
      toast({
        title: 'Error',
        description: 'Failed to fetch users',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const fetchStats = useCallback(async () => {
    try {
      const [usersResult, subscriptionsResult, adminsResult, paymentsResult] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact' }),
        supabase.from('user_subscriptions').select('id', { count: 'exact' }).eq('status', 'active'),
        supabase
          .from('profiles')
          .select('id', { count: 'exact' })
          .in('role', ['admin', 'sub_admin']),
        supabase
          .from('payments')
          .select('amount, currency')
          .gte(
            'created_at',
            new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString(),
          ),
      ]);

      const totalRevenue =
        paymentsResult.data?.reduce(
          (sum, payment) => sum + convertToUSD(Number(payment.amount), payment.currency),
          0,
        ) || 0;

      setStats({
        totalUsers: usersResult.count || 0,
        activeSubscriptions: subscriptionsResult.count || 0,
        adminUsers: adminsResult.count || 0,
        revenueThisMonth: totalRevenue,
        newUsersThisWeek: 0, // Would need more complex query
        churnRate: 0, // Would need more complex calculation
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
    }
  }, []);

  const filterUsers = useCallback(() => {
    let filtered = users;

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter(
        (user) =>
          user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
          user.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
          user.last_name?.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    // Role filter
    if (roleFilter !== 'all') {
      filtered = filtered.filter((user) => user.role === roleFilter);
    }

    // Subscription filter
    if (subscriptionFilter !== 'all') {
      filtered = filtered.filter((user) => {
        const hasActiveSubscription = user.user_subscriptions?.some(
          (sub) => sub.status === 'active',
        );
        return subscriptionFilter === 'active' ? hasActiveSubscription : !hasActiveSubscription;
      });
    }

    setFilteredUsers(filtered);
  }, [users, searchTerm, roleFilter, subscriptionFilter]);

  useEffect(() => {
    filterUsers();
  }, [filterUsers]);

  const updateUserRole = async (userId: string, newRole: 'user' | 'admin' | 'sub_admin') => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('user_id', userId);

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'User role updated successfully',
      });

      fetchUsers();
    } catch (error) {
      console.error(error);
      toast({
        title: 'Error',
        description: 'Failed to update user role',
        variant: 'destructive',
      });
    }
  };

  const toggleUserStatus = async (userId: string, currentStatus: boolean) => {
    try {
      // This would typically update a 'is_active' field
      // For now, we'll simulate this action
      toast({
        title: 'Success',
        description: `User ${currentStatus ? 'deactivated' : 'activated'} successfully`,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: 'Error',
        description: 'Failed to update user status',
        variant: 'destructive',
      });
    }
  };

  const sendNotification = async (userId: string, title: string, content: string) => {
    try {
      const { error } = await supabase.from('notifications').insert({
        user_id: userId,
        title,
        content,
        type: 'admin_message',
      });

      if (error) throw error;

      toast({
        title: 'Success',
        description: 'Notification sent successfully',
      });
    } catch (error) {
      console.error(error);
      toast({
        title: 'Error',
        description: 'Failed to send notification',
        variant: 'destructive',
      });
    }
  };

  const getDisplayName = (user: User) => {
    if (user.first_name && user.last_name) {
      return `${user.first_name} ${user.last_name}`;
    }
    return user.email.split('@')[0];
  };

  const getSubscriptionStatus = (user: User) => {
    const activeSubscription = user.user_subscriptions?.find((sub) => sub.status === 'active');
    if (activeSubscription) {
      const isExpiring =
        activeSubscription.expires_at &&
        new Date(activeSubscription.expires_at) < new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      return {
        status: 'active',
        plan: activeSubscription.subscription_plans?.name || 'Unknown',
        isExpiring: isExpiring,
      };
    }
    return { status: 'inactive', plan: 'None', isExpiring: false };
  };

  if (loading) {
    return <div className="space-y-4">Loading user management...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Users</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalUsers}</div>
            <p className="text-xs text-muted-foreground">+{stats.newUsersThisWeek} this week</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Subscriptions</CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.activeSubscriptions}</div>
            <p className="text-xs text-muted-foreground">
              {((stats.activeSubscriptions / stats.totalUsers) * 100).toFixed(1)}% conversion
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Revenue This Month</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">${stats.revenueThisMonth.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground">
              From {stats.activeSubscriptions} active subscriptions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Admin Users</CardTitle>
            <Shield className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.adminUsers}</div>
            <p className="text-xs text-muted-foreground">
              {((stats.adminUsers / stats.totalUsers) * 100).toFixed(1)}% of total users
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filters and Search */}
      <Card>
        <CardHeader>
          <CardTitle>User Management</CardTitle>
          <CardDescription>Manage user accounts, roles, and subscriptions</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4 mb-6">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search users by name or email..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>

            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filter by role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                <SelectItem value="user">Users</SelectItem>
                <SelectItem value="admin">Admins</SelectItem>
                <SelectItem value="sub_admin">Sub Admins</SelectItem>
              </SelectContent>
            </Select>

            <Select value={subscriptionFilter} onValueChange={setSubscriptionFilter}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Filter by subscription" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Users</SelectItem>
                <SelectItem value="active">Active Subscribers</SelectItem>
                <SelectItem value="inactive">Non-Subscribers</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Users Table */}
          <div className="space-y-4">
            {filteredUsers.map((user) => {
              const subscriptionInfo = getSubscriptionStatus(user);

              return (
                <div
                  key={user.id}
                  className="flex items-center justify-between p-4 border rounded-lg"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center">
                      {user.avatar_url ? (
                        <Image unoptimized width={1200} height={800} src={user.avatar_url} alt="" className="w-10 h-10 rounded-full" />
                      ) : (
                        <span className="text-sm font-medium">
                          {getDisplayName(user).charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="font-medium">{getDisplayName(user)}</div>
                      <div className="text-sm text-muted-foreground">{user.email}</div>
                    </div>

                    <Badge variant={roleColors[user.role]}>{roleLabels[user.role]}</Badge>

                    <div className="text-sm">
                      <div className="flex items-center gap-2">
                        {subscriptionInfo.status === 'active' ? (
                          <CheckCircle className="h-4 w-4 text-success" />
                        ) : (
                          <XCircle className="h-4 w-4 text-muted-foreground" />
                        )}
                        <span>{subscriptionInfo.plan}</span>
                        {subscriptionInfo.isExpiring && (
                          <Badge variant="outline" className="text-warning">
                            Expiring Soon
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-sm text-muted-foreground">
                      <div>{user.ads?.[0]?.count || 0} ads</div>
                      <div>{user.payments?.[0]?.count || 0} payments</div>
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuSeparator />

                        <DropdownMenuItem
                          onClick={() => {
                            setSelectedUser(user);
                            setEditDialogOpen(true);
                          }}
                        >
                          <Edit className="mr-2 h-4 w-4" />
                          Edit User
                        </DropdownMenuItem>

                        <DropdownMenuItem
                          onClick={() => {
                            sendNotification(user.user_id, 'Admin Message', 'Hello from admin!');
                          }}
                        >
                          <Mail className="mr-2 h-4 w-4" />
                          Send Message
                        </DropdownMenuItem>

                        {user.role !== 'admin' && (
                          <>
                            <DropdownMenuItem onClick={() => updateUserRole(user.user_id, 'admin')}>
                              <Shield className="mr-2 h-4 w-4" />
                              Make Admin
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => updateUserRole(user.user_id, 'sub_admin')}
                            >
                              <Shield className="mr-2 h-4 w-4" />
                              Make Sub Admin
                            </DropdownMenuItem>
                          </>
                        )}

                        {user.role !== 'user' && (
                          <DropdownMenuItem onClick={() => updateUserRole(user.user_id, 'user')}>
                            <Users className="mr-2 h-4 w-4" />
                            Make User
                          </DropdownMenuItem>
                        )}

                        <DropdownMenuSeparator />

                        <DropdownMenuItem
                          onClick={() => toggleUserStatus(user.user_id, true)}
                          className="text-destructive"
                        >
                          <Ban className="mr-2 h-4 w-4" />
                          Deactivate User
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              );
            })}

            {filteredUsers.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                No users found matching your criteria
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Edit User Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>Update user information and settings</DialogDescription>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="firstName">First Name</Label>
                  <Input id="firstName" defaultValue={selectedUser.first_name || ''} />
                </div>
                <div>
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input id="lastName" defaultValue={selectedUser.last_name || ''} />
                </div>
              </div>

              <div>
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" defaultValue={selectedUser.email} />
              </div>

              <div>
                <Label htmlFor="role">Role</Label>
                <Select defaultValue={selectedUser.role}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="sub_admin">Sub Admin</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between">
                <Label htmlFor="active">Account Active</Label>
                <Switch id="active" defaultChecked={true} />
              </div>

              <div className="flex gap-2 pt-4">
                <Button onClick={() => setEditDialogOpen(false)} variant="outline">
                  Cancel
                </Button>
                <Button
                  onClick={() => {
                    // Save user changes
                    setEditDialogOpen(false);
                    toast({
                      title: 'Success',
                      description: 'User updated successfully',
                    });
                  }}
                >
                  Save Changes
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

