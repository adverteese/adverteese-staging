'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DollarSign, Users, Plus, CheckCircle2, XCircle } from 'lucide-react';
import type { AppAdminAdminOnlySubscriptionsPageUserSubscription as UserSubscription, AppAdminAdminOnlySubscriptionsPageSubscriptionPlan as SubscriptionPlan, AppAdminAdminOnlySubscriptionsPageUser as User } from '@/types/pages/admin-only';


export default function SubscriptionManagement() {
  const [subscriptions, setSubscriptions] = useState<UserSubscription[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<UserSubscription | null>(null);
  const [editPlan, setEditPlan] = useState('');
  const [editStatus, setEditStatus] = useState('active');
  const [editExpiryDate, setEditExpiryDate] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (!showEditModal) {
      setEditingSubscription(null);
      setEditPlan('');
      setEditStatus('active');
      setEditExpiryDate('');
    }
  }, [showEditModal]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [subsResult, plansResult, usersResult] = await Promise.all([
        supabase.from('user_subscriptions').select('*').order('created_at', { ascending: false }),
        supabase.from('subscription_plans').select('*').eq('is_active', true),
        supabase.from('profiles').select('user_id, email, first_name, last_name'),
      ]);

      if (subsResult.error) throw subsResult.error;
      if (plansResult.error) throw plansResult.error;
      if (usersResult.error) throw usersResult.error;

      const now = new Date();
      const rawSubscriptions = subsResult.data || [];
      const expiredSubscriptions = rawSubscriptions.filter((sub) => {
        if (!sub.expires_at) return false;
        const expiresAt = new Date(sub.expires_at);
        const isEligibleStatus = ['active', 'paused'].includes(sub.status);
        return expiresAt < now && isEligibleStatus;
      });

      if (expiredSubscriptions.length > 0) {
        const { error: expireUpdateError } = await supabase
          .from('user_subscriptions')
          .update({ status: 'expired' })
          .in(
            'id',
            expiredSubscriptions.map((sub) => sub.id),
          );

        if (expireUpdateError) {
          console.error('Error marking subscriptions as expired:', expireUpdateError);
        }
      }

      const usersById = Object.fromEntries((usersResult.data || []).map((u) => [u.user_id, u]));
      const plansById = Object.fromEntries((plansResult.data || []).map((p) => [p.id, p]));

      const subscriptionsWithDetails = rawSubscriptions.map((sub) => {
        const expiresAt = sub.expires_at ? new Date(sub.expires_at) : null;
        const shouldMarkExpired =
          expiresAt && expiresAt < now && ['active', 'paused'].includes(sub.status);

        return {
          ...sub,
          status: shouldMarkExpired ? 'expired' : sub.status,
          profiles: usersById[sub.user_id] || {
            email: '',
            first_name: '',
            last_name: '',
          },
          subscription_plans: plansById[sub.plan_id] || {
            name: '',
            price: 0,
            tier: '',
          },
        };
      });

      setSubscriptions(subscriptionsWithDetails as UserSubscription[]);
      setPlans((plansResult.data as SubscriptionPlan[]) || []);
      const mappedUsers = (usersResult.data || []).map((u) => ({
        id: u.user_id,
        email: u.email,
        first_name: u.first_name,
        last_name: u.last_name,
      }));
      setUsers(mappedUsers as User[]);
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to load subscription data');
    } finally {
      setLoading(false);
    }
  };

  const createSubscription = async () => {
    if (!selectedUser || !selectedPlan) {
      toast.error('Please select both user and plan');
      return;
    }

    try {
      const expiresAt = expiryDate ? new Date(expiryDate).toISOString() : null;

      const { error } = await supabase.from('user_subscriptions').insert({
        user_id: selectedUser,
        plan_id: selectedPlan,
        status: 'active',
        started_at: new Date().toISOString(),
        expires_at: expiresAt,
      });

      if (error) throw error;

      toast.success('Subscription created successfully');
      setShowCreateModal(false);
      setSelectedUser('');
      setSelectedPlan('');
      setExpiryDate('');
      fetchData();
    } catch (error) {
      console.error('Error creating subscription:', error);
      toast.error('Failed to create subscription');
    }
  };

  const updateSubscriptionStatus = async (id: string, status: string) => {
    try {
      const { error } = await supabase.from('user_subscriptions').update({ status }).eq('id', id);

      if (error) throw error;

      toast.success(`Subscription ${status} successfully`);
      fetchData();
    } catch (error) {
      console.error('Error updating subscription:', error);
      toast.error('Failed to update subscription');
    }
  };

  const extendSubscription = async (id: string, days: number) => {
    try {
      const subscription = subscriptions.find((s) => s.id === id);
      if (!subscription) return;

      const currentExpiry = subscription.expires_at
        ? new Date(subscription.expires_at)
        : new Date();
      const newExpiry = new Date(currentExpiry.getTime() + days * 24 * 60 * 60 * 1000);

      const { error } = await supabase
        .from('user_subscriptions')
        .update({ expires_at: newExpiry.toISOString() })
        .eq('id', id);

      if (error) throw error;

      toast.success(`Subscription extended by ${days} days`);
      fetchData();
    } catch (error) {
      console.error('Error extending subscription:', error);
      toast.error('Failed to extend subscription');
    }
  };

  const openEditModal = (subscription: UserSubscription) => {
    setEditingSubscription(subscription);
    setEditPlan(subscription.plan_id);
    setEditStatus(subscription.status);
    setEditExpiryDate(subscription.expires_at ? subscription.expires_at.split('T')[0] : '');
    setShowEditModal(true);
  };

  const updateSubscription = async () => {
    if (!editingSubscription) {
      return;
    }

    if (!editPlan) {
      toast.error('Please select a subscription plan');
      return;
    }

    try {
      const payload = {
        plan_id: editPlan,
        status: editStatus,
        expires_at: editExpiryDate ? new Date(editExpiryDate).toISOString() : null,
      };

      const { error } = await supabase
        .from('user_subscriptions')
        .update(payload)
        .eq('id', editingSubscription.id);

      if (error) throw error;

      toast.success('Subscription updated successfully');
      setShowEditModal(false);
      fetchData();
    } catch (error) {
      console.error('Error updating subscription:', error);
      toast.error('Failed to update subscription');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-success text-success-foreground';
      case 'cancelled':
        return 'bg-destructive text-destructive-foreground';
      case 'expired':
        return 'bg-muted text-muted-foreground';
      case 'paused':
        return 'bg-blue-100 text-blue-800';
      default:
        return 'bg-secondary text-secondary-foreground';
    }
  };

  if (loading) {
    return (
      <DashboardLayout
        title="Subscription Management"
        subtitle="Manage user subscriptions and plans"
      >
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      title="Subscription Management"
      subtitle="Manage user subscriptions and plans"
      actions={
        <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="w-4 h-4 mr-2" />
              Create Subscription
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Subscription</DialogTitle>
              <DialogDescription>
                Assign a plan and optional expiry date to a user.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium">User</label>
                <Select value={selectedUser} onValueChange={setSelectedUser}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select user" />
                  </SelectTrigger>
                  <SelectContent>
                    {users.map((user) => (
                      <SelectItem key={user.id} value={user.id}>
                        {user.email} ({user.first_name} {user.last_name})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Plan</label>
                <Select value={selectedPlan} onValueChange={setSelectedPlan}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((plan) => (
                      <SelectItem key={plan.id} value={plan.id}>
                        {plan.name} (${plan.price}/{plan.tier})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium">Expiry Date (Optional)</label>
                <Input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                />
              </div>
              <Button onClick={createSubscription} className="w-full">
                Create Subscription
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      }
    >
      <div className="space-y-6">
        <Dialog open={showEditModal} onOpenChange={setShowEditModal}>
          <DialogContent>
            {editingSubscription ? (
              <div className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Update Subscription</DialogTitle>
                  <DialogDescription>
                    Modify the plan, status, or expiry even if the subscription has expired.
                  </DialogDescription>
                </DialogHeader>
                <div className="rounded-md bg-muted/40 p-3 text-sm">
                  <p className="font-medium">{editingSubscription.profiles.email}</p>
                  <p className="text-muted-foreground">
                    {editingSubscription.profiles.first_name} {editingSubscription.profiles.last_name}
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Plan</label>
                  <Select value={editPlan} onValueChange={setEditPlan}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select plan" />
                    </SelectTrigger>
                    <SelectContent>
                      {editingSubscription.plan_id &&
                        !plans.some((plan) => plan.id === editingSubscription.plan_id) && (
                          <SelectItem value={editingSubscription.plan_id}>
                            {editingSubscription.subscription_plans.name || 'Current Plan'} ($
                            {editingSubscription.subscription_plans.price}/
                            {editingSubscription.subscription_plans.tier})
                          </SelectItem>
                        )}
                      {plans.map((plan) => (
                        <SelectItem key={plan.id} value={plan.id}>
                          {plan.name} (${plan.price}/{plan.tier})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Status</label>
                  <Select value={editStatus} onValueChange={setEditStatus}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select status" />
                    </SelectTrigger>
                    <SelectContent>
                      {['active', 'paused', 'expired', 'cancelled'].map((status) => (
                        <SelectItem key={status} value={status}>
                          {status.charAt(0).toUpperCase() + status.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Expiry Date</label>
                  <Input
                    type="date"
                    value={editExpiryDate}
                    onChange={(e) => setEditExpiryDate(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setShowEditModal(false)}>
                    Cancel
                  </Button>
                  <Button onClick={updateSubscription}>Save changes</Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Select a subscription to update</DialogTitle>
                  <DialogDescription>
                    Choose a subscription from the table below to edit its details.
                  </DialogDescription>
                </DialogHeader>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Subscriptions</p>
                  <p className="text-2xl font-bold">{subscriptions.length}</p>
                </div>
                <Users className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Active</p>
                  <p className="text-2xl font-bold text-success">
                    {subscriptions.filter((s) => s.status === 'active').length}
                  </p>
                </div>
                <CheckCircle2 className="h-8 w-8 text-success" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Cancelled</p>
                  <p className="text-2xl font-bold text-destructive">
                    {subscriptions.filter((s) => s.status === 'cancelled').length}
                  </p>
                </div>
                <XCircle className="h-8 w-8 text-destructive" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Monthly Revenue</p>
                  <p className="text-2xl font-bold">
                    $
                    {subscriptions
                      .filter((s) => s.status === 'active')
                      .reduce((sum, s) => sum + s.subscription_plans.price, 0)
                      .toFixed(0)}
                  </p>
                </div>
                <DollarSign className="h-8 w-8 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>All Subscriptions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="hidden md:block overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Plan</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {subscriptions.map((subscription) => (
                    <TableRow key={subscription.id}>
                      <TableCell>
                        <div>
                          <p className="font-medium">{subscription.profiles.email}</p>
                          <p className="text-sm text-muted-foreground">
                            {subscription.profiles.first_name} {subscription.profiles.last_name}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium">{subscription.subscription_plans.name}</p>
                          <p className="text-sm text-muted-foreground">
                            ${subscription.subscription_plans.price}/
                            {subscription.subscription_plans.tier}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge className={getStatusColor(subscription.status)}>
                          {subscription.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(subscription.started_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        {subscription.expires_at
                          ? new Date(subscription.expires_at).toLocaleDateString()
                          : 'No expiry'}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(subscription)}
                          >
                            Edit
                          </Button>
                          {subscription.status === 'active' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateSubscriptionStatus(subscription.id, 'cancelled')}
                            >
                              Cancel
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => updateSubscriptionStatus(subscription.id, 'active')}
                            >
                              Activate
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => extendSubscription(subscription.id, 30)}
                          >
                            +30 days
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="space-y-4 md:hidden">
              {subscriptions.map((subscription) => (
                <div key={subscription.id} className="rounded-lg border p-4 shadow-sm space-y-3">
                  <div>
                    <p className="font-semibold break-all">{subscription.profiles.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {subscription.profiles.first_name} {subscription.profiles.last_name}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{subscription.subscription_plans.name}</span>
                    <span className="text-muted-foreground">
                      ${subscription.subscription_plans.price}/
                      {subscription.subscription_plans.tier}
                    </span>
                    <Badge className={getStatusColor(subscription.status)}>
                      {subscription.status}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                    <div>
                      <p className="font-medium text-foreground">Started</p>
                      <p>{new Date(subscription.started_at).toLocaleDateString()}</p>
                    </div>
                    <div>
                      <p className="font-medium text-foreground">Expires</p>
                      <p>
                        {subscription.expires_at
                          ? new Date(subscription.expires_at).toLocaleDateString()
                          : 'No expiry'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => openEditModal(subscription)}
                    >
                      Edit
                    </Button>
                    {subscription.status === 'active' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto"
                        onClick={() => updateSubscriptionStatus(subscription.id, 'cancelled')}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full sm:w-auto"
                        onClick={() => updateSubscriptionStatus(subscription.id, 'active')}
                      >
                        Activate
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => extendSubscription(subscription.id, 30)}
                    >
                      +30 days
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
