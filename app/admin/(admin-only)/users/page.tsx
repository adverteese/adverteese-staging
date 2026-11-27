'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  useAuth,
  parseFunctionError,
  EDGE_FUNCTION_REQUEST_ERROR,
  EDGE_FUNCTION_TOAST_MESSAGE,
} from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import {
  Users,
  Search,
  Filter,
  MoreHorizontal,
  Edit,
  Trash2,
  Shield,
  UserPlus,
  Download,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import logger from '@/lib/logger';
import { sanitizeLog } from '@/utils/sanitizeLog';
import type { AppAdminAdminOnlyUsersPageDeleteUserResponse as DeleteUserResponse, AppAdminAdminOnlyUsersPageUserProfile as UserProfile } from '@/types/pages/admin-only';


const escapeCsvValue = (value: string | null | undefined) => {
  if (value == null) return '';
  const stringValue = String(value);
  if (/[",\n]/.test(stringValue)) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
};

const UserManagement = () => {
  const { userProfile } = useAuth();
  const { toast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    email: '',
    first_name: '',
    last_name: '',
    role: 'user' as 'user' | 'admin' | 'sub_admin',
    password: '',
    invite: false,
  });
  const [addingUser, setAddingUser] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select(
          'id, user_id, email, first_name, last_name, role, avatar_url, created_at, updated_at',
        )
        .order('created_at', { ascending: false });

      if (error) throw error;

      setUsers((data as UserProfile[]) || []);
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

  const filterUsers = useCallback(() => {
    let filtered = users;

    if (searchTerm) {
      filtered = filtered.filter(
        (user) =>
          user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
          `${user.first_name} ${user.last_name}`.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    if (roleFilter !== 'all') {
      filtered = filtered.filter((user) => user.role === roleFilter);
    }

    setFilteredUsers(filtered);
  }, [users, searchTerm, roleFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    filterUsers();
  }, [filterUsers]);

  const canManageUser = (targetUser: UserProfile) => {
    // Sub-admins cannot manage admin accounts
    if (userProfile?.role === 'sub_admin' && targetUser.role === 'admin') {
      return false;
    }
    return true;
  };

  const canEditUser = (targetUser: UserProfile) => {
    // Sub-admins cannot edit admin accounts
    if (userProfile?.role === 'sub_admin' && targetUser.role === 'admin') {
      return false;
    }
    return true;
  };

  const handleRoleChange = async (userId: string, newRole: 'user' | 'admin' | 'sub_admin') => {
    const targetUser = users.find((u) => u.user_id === userId);
    if (!targetUser || !canManageUser(targetUser)) {
      toast({
        title: 'Error',
        description: "You don't have permission to manage this user",
        variant: 'destructive',
      });
      return;
    }

    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq('user_id', userId);

      if (error) throw error;

      setUsers(users.map((user) => (user.user_id === userId ? { ...user, role: newRole } : user)));

      toast({
        title: 'Success',
        description: 'User role updated successfully',
      });
    } catch (error) {
      console.error('Error updating user role:', error);
      toast({
        title: 'Error',
        description: 'Failed to update user role',
        variant: 'destructive',
      });
    }
  };

  const handleDeleteUser = async (userId: string) => {
    const targetUser = users.find((u) => u.user_id === userId);
    if (!targetUser || !canManageUser(targetUser)) {
      toast({
        title: 'Error',
        description: "You don't have permission to delete this user",
        variant: 'destructive',
      });
      return;
    }

    if (!confirm('Are you sure you want to delete this user? This action cannot be undone.')) {
      return;
    }

    try {
      const { data, error } = await supabase.functions.invoke('admin-delete-user', {
        body: { user_id: userId },
      });

      if (error || (data as DeleteUserResponse)?.error) {
        throw error || new Error((data as DeleteUserResponse).error || 'Unknown error');
      }

      setUsers(users.filter((user) => user.user_id !== userId));
      toast({
        title: 'Success',
        description: 'User deleted successfully',
      });
    } catch (error: unknown) {
      console.error('Error deleting user:', error);
      const message = await parseFunctionError(error, 'Failed to delete user');
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    }
  };

  const handleAddUser = async () => {
    if (!newUser.email) {
      toast({
        title: 'Error',
        description: 'Email is required',
        variant: 'destructive',
      });
      return;
    }
    if (!newUser.invite && !newUser.password) {
      toast({
        title: 'Error',
        description: 'Password is required unless sending an invite',
        variant: 'destructive',
      });
      return;
    }

    try {
      setAddingUser(true);
      const email = newUser.email.trim();
      const first_name = newUser.first_name.trim();
      const last_name = newUser.last_name.trim();
      const requestBody = {
        email,
        first_name,
        last_name,
        role: newUser.role,
        password: newUser.invite ? undefined : newUser.password,
        invite: newUser.invite,
      };
      const { data, error } = await supabase.functions.invoke('admin-create-user', {
        body: requestBody,
      });

      if (error || data?.error) {
        const err = (error || data?.error) as { message?: string };
        logger.error('Admin create user failed', {
          error: sanitizeLog(err),
          request: sanitizeLog(requestBody),
          response: sanitizeLog(data),
        });
        if (err?.message === EDGE_FUNCTION_REQUEST_ERROR) {
          toast({
            title: 'Error',
            description: EDGE_FUNCTION_TOAST_MESSAGE,
            variant: 'destructive',
          });
          return;
        }
        throw err;
      }

      toast({
        title: 'Success',
        description: 'User created successfully',
      });
      setIsAddDialogOpen(false);
      setNewUser({
        email: '',
        first_name: '',
        last_name: '',
        role: 'user',
        password: '',
        invite: false,
      });
      await fetchUsers();
      filterUsers();
    } catch (error: unknown) {
      logger.error('Error creating user', { error });
      const message = await parseFunctionError(error, 'Failed to create user');
      toast({
        title: 'Error',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setAddingUser(false);
    }
  };

  const handleEditUser = async () => {
    if (!editingUser || !canEditUser(editingUser)) {
      toast({
        title: 'Error',
        description: "You don't have permission to edit this user",
        variant: 'destructive',
      });
      return;
    }

    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          first_name: editingUser.first_name,
          last_name: editingUser.last_name,
          role: editingUser.role,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', editingUser.user_id);

      if (error) throw error;

      setUsers(users.map((user) => (user.user_id === editingUser.user_id ? editingUser : user)));

      setIsEditDialogOpen(false);
      setEditingUser(null);

      toast({
        title: 'Success',
        description: 'User updated successfully',
      });
    } catch (error) {
      console.error('Error updating user:', error);
      toast({
        title: 'Error',
        description: 'Failed to update user',
        variant: 'destructive',
      });
    }
  };

  const exportNonAdminUsers = useCallback(() => {
    const nonAdminUsers = users.filter((user) => user.role !== 'admin');

    if (nonAdminUsers.length === 0) {
      toast({
        title: 'No users to export',
        description: 'There are no non-admin users available for export.',
      });
      return;
    }

    try {
      const headers = ['Full Name', 'Email', 'Joined'];
      const rows = nonAdminUsers.map((user) => {
        const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || 'N/A';
        const joined = new Date(user.created_at).toLocaleDateString();
        return [fullName, user.email, joined];
      });

      const csvContent = [headers, ...rows]
        .map((row) => row.map((value) => escapeCsvValue(value)).join(','))
        .join('\n');

      const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `non-admin-users-${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);

      toast({
        title: 'Export complete',
        description: `Exported ${nonAdminUsers.length} users to CSV.`,
      });
    } catch (error) {
      console.error('Error exporting users:', error);
      toast({
        title: 'Export failed',
        description: 'There was a problem creating the CSV file.',
        variant: 'destructive',
      });
    }
  }, [users, toast]);

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'admin':
        return 'bg-red-100 text-red-800';
      case 'sub_admin':
        return 'bg-orange-100 text-orange-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const renderUserActions = (user: UserProfile) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-8 w-8 p-0">
          <span className="sr-only">Open menu</span>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Actions</DropdownMenuLabel>
        {canEditUser(user) && (
          <DropdownMenuItem
            onClick={() => {
              setEditingUser(user);
              setIsEditDialogOpen(true);
            }}
          >
            <Edit className="mr-2 h-4 w-4" />
            Edit User
          </DropdownMenuItem>
        )}
        {!canEditUser(user) && (
          <DropdownMenuItem disabled>
            <Edit className="mr-2 h-4 w-4" />
            Edit User (Restricted)
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {canManageUser(user) && (
          <>
            <DropdownMenuItem
              onClick={() => handleRoleChange(user.user_id, 'user')}
              disabled={user.role === 'user'}
            >
              <Shield className="mr-2 h-4 w-4" />
              Make User
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => handleRoleChange(user.user_id, 'sub_admin')}
              disabled={user.role === 'sub_admin'}
            >
              <Shield className="mr-2 h-4 w-4" />
              Make Sub Admin
            </DropdownMenuItem>
            {userProfile?.role === 'admin' && (
              <DropdownMenuItem
                onClick={() => handleRoleChange(user.user_id, 'admin')}
                disabled={user.role === 'admin'}
              >
                <Shield className="mr-2 h-4 w-4" />
                Make Admin
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => handleDeleteUser(user.user_id)}
              className="text-destructive"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Delete User
            </DropdownMenuItem>
          </>
        )}
        {!canManageUser(user) && (
          <DropdownMenuItem disabled>
            <Shield className="mr-2 h-4 w-4" />
            Admin User (Protected)
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (loading) {
    return (
      <DashboardLayout title="User Management">
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="User Management"
      subtitle="Manage platform users and their permissions"
      actions={
        (userProfile?.role === 'admin' || userProfile?.role === 'sub_admin') && (
          <Button className="flex items-center space-x-2" onClick={() => setIsAddDialogOpen(true)}>
            <UserPlus className="w-4 h-4" />
            <span>Add User</span>
          </Button>
        )
      }
    >
      <div className="space-y-6">
        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-col gap-2 sm:flex-row sm:items-center sm:space-x-2">
              <Filter className="w-5 h-5" />
              <span>Filters</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:gap-4">
              <div className="w-full sm:flex-1">
                <Label htmlFor="search">Search Users</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="search"
                    placeholder="Search by name or email..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="w-full sm:w-auto">
                <Label htmlFor="role-filter">Filter by Role</Label>
                <Select value={roleFilter} onValueChange={setRoleFilter}>
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="All Roles" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Roles</SelectItem>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="sub_admin">Sub Admin</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Users Table */}
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center space-x-2">
              <Users className="w-5 h-5" />
              <span>Users ({filteredUsers.length})</span>
            </CardTitle>
            <Button
              variant="outline"
              className="w-full sm:w-auto"
              onClick={exportNonAdminUsers}
            >
              <Download className="h-4 w-4 mr-2" />
              Export Non-Admin Users
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="hidden w-full overflow-x-auto sm:block">
              <Table className="w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Joined</TableHead>
                    <TableHead>Last Updated</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center space-x-3">
                          <Avatar className="w-8 h-8">
                            <AvatarImage src={user.avatar_url || undefined} />
                            <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                              {user.first_name?.[0]}
                              {user.last_name?.[0]}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-medium">
                              {user.first_name} {user.last_name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              ID: {user.user_id.slice(0, 8)}...
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="break-all">{user.email}</TableCell>
                      <TableCell>
                        <Badge className={getRoleBadgeColor(user.role)}>{user.role}</Badge>
                      </TableCell>
                      <TableCell>{new Date(user.created_at).toLocaleDateString()}</TableCell>
                      <TableCell>{new Date(user.updated_at).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right">{renderUserActions(user)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="grid gap-4 sm:hidden">
              {filteredUsers.map((user) => (
                <div key={user.id} className="rounded-lg border bg-card p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={user.avatar_url || undefined} />
                      <AvatarFallback className="bg-primary text-primary-foreground text-sm">
                        {user.first_name?.[0]}
                        {user.last_name?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 space-y-2">
                      <div>
                        <p className="font-semibold leading-tight">
                          {user.first_name} {user.last_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          ID: {user.user_id.slice(0, 8)}...
                        </p>
                      </div>
                      <div className="text-sm text-muted-foreground break-all">{user.email}</div>
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <Badge className={getRoleBadgeColor(user.role)}>{user.role}</Badge>
                        <span>Joined {new Date(user.created_at).toLocaleDateString()}</span>
                        <span>Updated {new Date(user.updated_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex-shrink-0">{renderUserActions(user)}</div>
                  </div>
                </div>
              ))}
            </div>

            {filteredUsers.length === 0 && (
              <div className="text-center py-8">
                <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No users found</h3>
                <p className="text-muted-foreground">
                  Try adjusting your search or filter criteria
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Add User Dialog */}
        {(userProfile?.role === 'admin' || userProfile?.role === 'sub_admin') && (
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add User</DialogTitle>
                <DialogDescription>Create a new user or send an invitation.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="email" className="text-left sm:text-right">
                    Email
                  </Label>
                  <Input
                    id="email"
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    className="sm:col-span-3"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="new-first-name" className="text-left sm:text-right">
                    First Name
                  </Label>
                  <Input
                    id="new-first-name"
                    value={newUser.first_name}
                    onChange={(e) => setNewUser({ ...newUser, first_name: e.target.value })}
                    className="sm:col-span-3"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="new-last-name" className="text-left sm:text-right">
                    Last Name
                  </Label>
                  <Input
                    id="new-last-name"
                    value={newUser.last_name}
                    onChange={(e) => setNewUser({ ...newUser, last_name: e.target.value })}
                    className="sm:col-span-3"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="new-role" className="text-left sm:text-right">
                    Role
                  </Label>
                  <Select
                    value={newUser.role}
                    onValueChange={(value) =>
                      setNewUser({
                        ...newUser,
                        role: value as 'user' | 'admin' | 'sub_admin',
                      })
                    }
                  >
                    <SelectTrigger className="sm:col-span-3">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="sub_admin">Sub Admin</SelectItem>
                      {userProfile?.role === 'admin' && (
                        <SelectItem value="admin">Admin</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="invite" className="text-left sm:text-right">
                    Send Invite
                  </Label>
                  <Switch
                    id="invite"
                    checked={newUser.invite}
                    onCheckedChange={(checked) =>
                      setNewUser({ ...newUser, invite: checked, password: '' })
                    }
                    className="justify-self-start sm:col-span-3"
                  />
                </div>
                {!newUser.invite && (
                  <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                    <Label htmlFor="new-password" className="text-left sm:text-right">
                      Password
                    </Label>
                    <Input
                      id="new-password"
                      type="password"
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                      className="sm:col-span-3"
                    />
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button onClick={handleAddUser} disabled={addingUser}>
                  {addingUser ? 'Creating...' : 'Create User'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {/* Edit User Dialog */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>Update user information and permissions.</DialogDescription>
            </DialogHeader>
            {editingUser && canEditUser(editingUser) && (
              <div className="grid gap-4 py-4">
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="first-name" className="text-left sm:text-right">
                    First Name
                  </Label>
                  <Input
                    id="first-name"
                    value={editingUser.first_name ?? ''}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        first_name: e.target.value,
                      })
                    }
                    className="sm:col-span-3"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="last-name" className="text-left sm:text-right">
                    Last Name
                  </Label>
                  <Input
                    id="last-name"
                    value={editingUser.last_name ?? ''}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        last_name: e.target.value,
                      })
                    }
                    className="sm:col-span-3"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-4 sm:items-center sm:gap-4">
                  <Label htmlFor="role" className="text-left sm:text-right">
                    Role
                  </Label>
                  <Select
                    value={editingUser.role}
                    onValueChange={(value: 'user' | 'admin' | 'sub_admin') =>
                      setEditingUser({ ...editingUser, role: value })
                    }
                    disabled={!canManageUser(editingUser)}
                  >
                    <SelectTrigger className="sm:col-span-3">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="sub_admin">Sub Admin</SelectItem>
                      {userProfile?.role === 'admin' && (
                        <SelectItem value="admin">Admin</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            {editingUser && !canEditUser(editingUser) && (
              <div className="py-4 text-center">
                <p className="text-sm text-muted-foreground">
                  You don't have permission to edit this user.
                </p>
              </div>
            )}
            <DialogFooter>
              <Button type="submit" onClick={handleEditUser}>
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
};

export default UserManagement;
