import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Users, ArrowRight, Search } from 'lucide-react';

interface UserSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: string;
  started_at: string;
  expires_at: string | null;
  profiles: {
    email: string;
    first_name: string | null;
    last_name: string | null;
  };
  subscription_plans: {
    name: string;
    tier: string;
    price: number;
  };
}

interface SubscriptionPlan {
  id: string;
  name: string;
  tier: string;
  price: number;
  is_active: boolean;
}

interface UserMigrationToolProps {
  onMigrationComplete: () => void;
}

export default function UserMigrationTool({ onMigrationComplete }: UserMigrationToolProps) {
  const [subscriptions, setSubscriptions] = useState<UserSubscription[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [targetPlanId, setTargetPlanId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tierFilter, setTierFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [migrating, setMigrating] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);

      // Fetch user subscriptions with profile and plan data
      const { data: subscriptionsData, error: subscriptionsError } = await supabase
        .from('user_subscriptions')
        .select(
          `
          *,
          subscription_plans(name, tier, price)
        `,
        )
        .order('started_at', { ascending: false });

      if (subscriptionsError) throw subscriptionsError;

      // Fetch profiles separately
      const userIds = subscriptionsData?.map((sub) => sub.user_id) || [];
      const { data: profilesData, error: profilesError } = await supabase
        .from('profiles')
        .select('user_id, email, first_name, last_name')
        .in('user_id', userIds);

      if (profilesError) throw profilesError;

      // Combine the data
      const enrichedSubscriptions =
        subscriptionsData?.map((sub) => ({
          ...sub,
          profiles: profilesData?.find((profile) => profile.user_id === sub.user_id) || {
            email: 'Unknown',
            first_name: null,
            last_name: null,
          },
        })) || [];

      // Fetch all active plans for migration target
      const { data: plansData, error: plansError } = await supabase
        .from('subscription_plans')
        .select('id, name, tier, price, is_active')
        .eq('is_active', true)
        .order('price', { ascending: true });

      if (plansError) throw plansError;

      setSubscriptions(enrichedSubscriptions);
      setPlans(plansData || []);
    } catch (error) {
      console.error('Error fetching data:', error);
      toast.error('Failed to fetch data');
    } finally {
      setLoading(false);
    }
  };

  const filteredSubscriptions = subscriptions.filter((sub) => {
    const matchesSearch =
      searchTerm === '' ||
      sub.profiles.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      `${sub.profiles.first_name || ''} ${sub.profiles.last_name || ''}`
        .toLowerCase()
        .includes(searchTerm.toLowerCase()) ||
      sub.subscription_plans.name.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || sub.status === statusFilter;
    const matchesTier = tierFilter === 'all' || sub.subscription_plans.tier === tierFilter;

    return matchesSearch && matchesStatus && matchesTier;
  });

  const handleUserSelection = (userId: string) => {
    setSelectedUsers((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const handleSelectAll = () => {
    if (selectedUsers.length === filteredSubscriptions.length) {
      setSelectedUsers([]);
    } else {
      setSelectedUsers(filteredSubscriptions.map((sub) => sub.user_id));
    }
  };

  const handleMigration = async () => {
    if (!targetPlanId || selectedUsers.length === 0) {
      toast.error('Please select users and target plan');
      return;
    }

    try {
      setMigrating(true);

      // Update user subscriptions
      const { error } = await supabase
        .from('user_subscriptions')
        .update({
          plan_id: targetPlanId,
          updated_at: new Date().toISOString(),
        })
        .in('user_id', selectedUsers);

      if (error) throw error;

      // Log the migration action
      for (const userId of selectedUsers) {
        await supabase.rpc('log_security_event', {
          p_action: 'user_migration',
          p_resource_type: 'subscription',
          p_resource_id: userId,
          p_new_values: { target_plan_id: targetPlanId },
        });
      }

      toast.success(`Successfully migrated ${selectedUsers.length} users`);
      setSelectedUsers([]);
      setTargetPlanId('');
      fetchData();
      onMigrationComplete();
    } catch (error) {
      console.error('Error migrating users:', error);
      toast.error('Failed to migrate users');
    } finally {
      setMigrating(false);
    }
  };

  const targetPlan = plans.find((plan) => plan.id === targetPlanId);

  if (loading) {
    return <div>Loading...</div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            User Migration Tool
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label htmlFor="search">Search Users</Label>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="search"
                  placeholder="Search by email or name..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Status Filter</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                  <SelectItem value="paused">Paused</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Tier Filter</Label>
              <Select value={tierFilter} onValueChange={setTierFilter}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tiers</SelectItem>
                  <SelectItem value="free">Free</SelectItem>
                  <SelectItem value="basic">Basic</SelectItem>
                  <SelectItem value="premium">Premium</SelectItem>
                  <SelectItem value="enterprise">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Migration Controls */}
          {selectedUsers.length > 0 && (
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="font-medium">
                      {selectedUsers.length} user
                      {selectedUsers.length !== 1 ? 's' : ''} selected
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Choose a target plan to migrate these users
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Select value={targetPlanId} onValueChange={setTargetPlanId}>
                      <SelectTrigger className="w-[200px]">
                        <SelectValue placeholder="Select target plan" />
                      </SelectTrigger>
                      <SelectContent>
                        {plans.map((plan) => (
                          <SelectItem key={plan.id} value={plan.id}>
                            {plan.name} (${plan.price})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          disabled={!targetPlanId || migrating}
                          className="flex items-center gap-2"
                        >
                          <ArrowRight className="h-4 w-4" />
                          Migrate Users
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Confirm User Migration</AlertDialogTitle>
                          <AlertDialogDescription>
                            Are you sure you want to migrate {selectedUsers.length} user
                            {selectedUsers.length !== 1 ? 's' : ''} to the "{targetPlan?.name}"
                            plan? This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={handleMigration}>
                            Migrate Users
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Users Table */}
          <div className="hidden overflow-x-auto md:block">
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">
                    <Checkbox
                      checked={
                        selectedUsers.length === filteredSubscriptions.length &&
                        filteredSubscriptions.length > 0
                      }
                      onCheckedChange={() => handleSelectAll()}
                      aria-label="Select all users"
                    />
                  </TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Current Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Expires</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSubscriptions.map((subscription) => (
                  <TableRow key={subscription.id}>
                    <TableCell>
                      <Checkbox
                        checked={selectedUsers.includes(subscription.user_id)}
                        onCheckedChange={() => handleUserSelection(subscription.user_id)}
                        aria-label={`Select ${subscription.profiles.email}`}
                      />
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{subscription.profiles.email}</p>
                        {(subscription.profiles.first_name || subscription.profiles.last_name) && (
                          <p className="text-sm text-muted-foreground">
                            {subscription.profiles.first_name} {subscription.profiles.last_name}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">{subscription.subscription_plans.name}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <Badge variant="outline">{subscription.subscription_plans.tier}</Badge>
                          <span className="text-sm text-muted-foreground">
                            ${subscription.subscription_plans.price}/month
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={subscription.status === 'active' ? 'default' : 'secondary'}>
                        {subscription.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(subscription.started_at).toLocaleDateString()}</TableCell>
                    <TableCell>
                      {subscription.expires_at
                        ? new Date(subscription.expires_at).toLocaleDateString()
                        : 'Never'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="space-y-4 md:hidden">
            {filteredSubscriptions.map((subscription) => (
              <div key={subscription.id} className="space-y-3 rounded-lg border p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-semibold break-all">{subscription.profiles.email}</p>
                    {(subscription.profiles.first_name || subscription.profiles.last_name) && (
                      <p className="text-sm text-muted-foreground">
                        {subscription.profiles.first_name} {subscription.profiles.last_name}
                      </p>
                    )}
                  </div>
                  <Checkbox
                    checked={selectedUsers.includes(subscription.user_id)}
                    onCheckedChange={() => handleUserSelection(subscription.user_id)}
                    aria-label={`Select ${subscription.profiles.email}`}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{subscription.subscription_plans.name}</span>
                  <Badge variant="outline">{subscription.subscription_plans.tier}</Badge>
                  <span className="text-muted-foreground">
                    ${subscription.subscription_plans.price}/month
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-foreground">
                      Started
                    </p>
                    <p>{new Date(subscription.started_at).toLocaleDateString()}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-foreground">
                      Expires
                    </p>
                    <p>
                      {subscription.expires_at
                        ? new Date(subscription.expires_at).toLocaleDateString()
                        : 'Never'}
                    </p>
                  </div>
                </div>

                <Badge variant={subscription.status === 'active' ? 'default' : 'secondary'}>
                  {subscription.status}
                </Badge>
              </div>
            ))}
          </div>

          {filteredSubscriptions.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No subscriptions found matching your criteria
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
