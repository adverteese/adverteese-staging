import React, { useState, useEffect, useCallback } from 'react';
import { Link } from '@/lib/navigation';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Users, ArrowRight, UserCheck, Crown } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

interface UserData {
  id: string;
  email: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  role: string;
  created_at: string;
}

export function AdminUserOverview() {
  const { session, userProfile } = useAuth();
  const [users, setUsers] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userCounts, setUserCounts] = useState({
    total: 0,
    admins: 0,
    regular: 0,
    recent: 0,
  });
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const fetchUsers = useCallback(async () => {
    if (!session?.access_token || !isAdmin) {
      setLoading(false);
      setUsers([]);
      setUserCounts({ total: 0, admins: 0, regular: 0, recent: 0 });
      setError(isAdmin ? null : 'Admin access required to view user overview.');
      return;
    }

    try {
      setError(null);
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const [recentUsersResult, allUsersResult, recentCountResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, email, first_name, last_name, avatar_url, role, created_at')
          .order('created_at', { ascending: false })
          .limit(5),
        supabase.from('profiles').select('role', { count: 'exact' }),
        supabase
          .from('profiles')
          .select('id', { count: 'exact' })
          .gte('created_at', weekAgo.toISOString()),
      ]);

      if (recentUsersResult.error) {
        console.error('Error fetching recent users:', recentUsersResult.error);
        if ((recentUsersResult.error as { code?: string }).code === '42501') {
          setError('Permission denied while fetching recent users.');
          return;
        }
      }
      if (allUsersResult.error) {
        console.error('Error fetching all users:', allUsersResult.error);
        if ((allUsersResult.error as { code?: string }).code === '42501') {
          setError('Permission denied while fetching user counts.');
          return;
        }
      }
      if (recentCountResult.error) {
        console.error('Error fetching recent user count:', recentCountResult.error);
        if ((recentCountResult.error as { code?: string }).code === '42501') {
          setError('Permission denied while fetching recent user count.');
          return;
        }
      }

      const recentUsers = recentUsersResult.data ?? [];
      const allUsersData = allUsersResult.data ?? [];
      const recentCount = recentCountResult.count ?? 0;

      const adminCount = allUsersData.filter(
        (user) => user.role === 'admin' || user.role === 'sub_admin',
      ).length;

      setUsers(recentUsers);
      setUserCounts({
        total: allUsersResult.count ?? 0,
        admins: adminCount,
        regular: (allUsersResult.count ?? 0) - adminCount,
        recent: recentCount,
      });
    } catch (error) {
      console.error('Error fetching users:', error);
      setError(error instanceof Error ? error.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, isAdmin]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'admin':
        return <Crown className="h-3 w-3" />;
      case 'sub_admin':
        return <UserCheck className="h-3 w-3" />;
      default:
        return <Users className="h-3 w-3" />;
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

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            User Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex items-center space-x-4">
                <div className="h-10 w-10 bg-muted rounded-full" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            User Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{error}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          User Overview
        </CardTitle>
        <Link to="/admin/users">
          <Button variant="ghost" size="sm">
            Manage Users <ArrowRight className="h-4 w-4 ml-1" />
          </Button>
        </Link>
      </CardHeader>
      <CardContent>
        {/* User Statistics */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="text-center">
            <div className="text-2xl font-bold text-primary">{userCounts.total}</div>
            <div className="text-sm text-muted-foreground">Total Users</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-secondary">{userCounts.admins}</div>
            <div className="text-sm text-muted-foreground">Admin Users</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-accent">{userCounts.regular}</div>
            <div className="text-sm text-muted-foreground">Regular Users</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-success">{userCounts.recent}</div>
            <div className="text-sm text-muted-foreground">This Week</div>
          </div>
        </div>

        {/* Recent Users */}
        <div className="space-y-4">
          <h4 className="font-medium text-foreground">Recent Users</h4>
          {users.length === 0 ? (
            <p className="text-sm text-muted-foreground">No users found</p>
          ) : (
            users.map((user) => (
              <div key={user.id} className="flex items-center space-x-4">
                <Avatar>
                  <AvatarImage src={user.avatar_url} />
                  <AvatarFallback>
                    {user.first_name?.[0] || user.email[0].toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 space-y-1">
                  <p className="text-sm font-medium">
                    {user.first_name && user.last_name
                      ? `${user.first_name} ${user.last_name}`
                      : user.email}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {user.email} • {new Date(user.created_at).toLocaleDateString()}
                  </p>
                </div>
                <Badge variant={getRoleVariant(user.role)} className="flex items-center gap-1">
                  {getRoleIcon(user.role)}
                  {user.role}
                </Badge>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

