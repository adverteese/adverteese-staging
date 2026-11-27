import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import {
  CheckCircle,
  XCircle,
  AlertTriangle,
  Loader2,
  Database,
  Shield,
  Settings,
  Users,
  Activity,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface HealthCheck {
  name: string;
  status: 'checking' | 'pass' | 'fail' | 'warning';
  message: string;
  icon: LucideIcon;
  details?: string;
}

export const AdminHealthCheck: React.FC = () => {
  const [checks, setChecks] = useState<HealthCheck[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const { user, userProfile, session } = useAuth();
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';

  const runHealthChecks = useCallback(async () => {
    setIsRunning(true);
    const newChecks: HealthCheck[] = [];

    // 1. Check user authentication and role
    const authCheck: HealthCheck = {
      name: 'Authentication & Role',
      status: 'checking',
      message: 'Checking user authentication and admin role...',
      icon: Shield,
    };

    if (!user) {
      authCheck.status = 'fail';
      authCheck.message = 'User not authenticated';
    } else if (!session?.access_token) {
      authCheck.status = 'fail';
      authCheck.message = 'No active session found';
    } else if (!isAdmin) {
      authCheck.status = 'fail';
      authCheck.message = 'User does not have admin privileges';
      authCheck.details = `Current role: ${userProfile?.role || 'unknown'}`;
    } else {
      authCheck.status = 'pass';
      authCheck.message = `Admin access verified (${userProfile.role})`;
    }
    newChecks.push(authCheck);

    if (authCheck.status !== 'pass') {
      setChecks(newChecks);
      setIsRunning(false);
      return;
    }

    // 2. Check database connectivity
    const dbCheck: HealthCheck = {
      name: 'Database Connectivity',
      status: 'checking',
      message: 'Testing database connection...',
      icon: Database,
    };

    try {
      const { error } = await supabase.from('profiles').select('count').limit(1);
      if (error) throw error;
      dbCheck.status = 'pass';
      dbCheck.message = 'Database connection successful';
    } catch (error) {
      dbCheck.status = 'fail';
      dbCheck.message = 'Database connection failed';
      dbCheck.details = error instanceof Error ? error.message : String(error);
    }
    newChecks.push(dbCheck);

    // 3. Check admin-ads edge function
    const adminAdsCheck: HealthCheck = {
      name: 'Admin Ads Function',
      status: 'checking',
      message: 'Testing admin ads edge function...',
      icon: Settings,
    };

    try {
      const { data, error } = await supabase.functions.invoke('admin-ads', {
        body: { action: 'list' },
      });

      if (error) throw error;

      adminAdsCheck.status = 'pass';
      adminAdsCheck.message = 'Admin ads function working';
      adminAdsCheck.details = `Found ${data?.ads?.length || 0} ads`;
    } catch (error) {
      adminAdsCheck.status = 'fail';
      adminAdsCheck.message = 'Admin ads function failed';
      adminAdsCheck.details = error instanceof Error ? error.message : String(error);
    }
    newChecks.push(adminAdsCheck);

    // 4. Check platform-config edge function
    const platformConfigCheck: HealthCheck = {
      name: 'Platform Configuration',
      status: 'checking',
      message: 'Testing platform config edge function...',
      icon: Settings,
    };

    try {
      const { data, error } = await supabase.functions.invoke('platform-config', {
        body: { action: 'get' },
      });

      if (error) throw error;

      platformConfigCheck.status = 'pass';
      platformConfigCheck.message = 'Platform config function working';
      platformConfigCheck.details = `Found ${data?.data?.length || 0} platform configurations`;
    } catch (error) {
      platformConfigCheck.status = 'fail';
      platformConfigCheck.message = 'Platform config function failed';
      platformConfigCheck.details = error instanceof Error ? error.message : String(error);
    }
    newChecks.push(platformConfigCheck);

    // 5. Replay publishing diagnostics (latest failing ad in lookback window)
    const diagnosticsCheck: HealthCheck = {
      name: 'Publish Diagnostics Replay',
      status: 'checking',
      message: 'Replaying publish preflight for latest failing publication...',
      icon: Activity,
    };

    try {
      const { data, error } = await supabase.functions.invoke('platform-publish-diagnostics', {
        body: { lookbackHours: 24, replayPreflight: true },
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'Diagnostics function returned an unexpected payload');
      }

      const blockingCount = Array.isArray(data?.preflightReplay?.blockingIssues)
        ? data.preflightReplay.blockingIssues.length
        : 0;
      const targetAdId =
        typeof data?.target?.adId === 'string' && data.target.adId.length > 0
          ? data.target.adId
          : 'unknown';
      const platformList = Array.isArray(data?.target?.platforms)
        ? data.target.platforms.join(', ')
        : '';

      diagnosticsCheck.status = blockingCount > 0 ? 'warning' : 'pass';
      diagnosticsCheck.message =
        blockingCount > 0
          ? `Preflight replay found ${blockingCount} blocking issue(s).`
          : 'Diagnostics replay completed with no blocking issues.';
      diagnosticsCheck.details = `Target ad: ${targetAdId}${platformList ? ` • Platforms: ${platformList}` : ''}`;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.toLowerCase().includes('no publication records found')) {
        diagnosticsCheck.status = 'warning';
        diagnosticsCheck.message = 'No recent failed publications were found to replay.';
        diagnosticsCheck.details = 'Create or retry a failed publish to exercise diagnostics replay.';
      } else {
        diagnosticsCheck.status = 'fail';
        diagnosticsCheck.message = 'Publish diagnostics replay failed';
        diagnosticsCheck.details = message;
      }
    }
    newChecks.push(diagnosticsCheck);

    // 6. Run failure spike monitor in dry-run mode
    const monitorCheck: HealthCheck = {
      name: 'Publish Failure Spike Monitor',
      status: 'checking',
      message: 'Evaluating failure-class thresholds in dry-run mode...',
      icon: Activity,
    };

    try {
      const { data, error } = await supabase.functions.invoke('monitor-platform-publish-failures', {
        body: { dryRun: true, lookbackHours: 6 },
      });

      if (error) throw error;
      if (!data?.success) {
        throw new Error(data?.error || 'Monitor function returned an unexpected payload');
      }

      const triggeredGroups = Array.isArray(data?.triggeredGroups) ? data.triggeredGroups : [];
      monitorCheck.status = triggeredGroups.length > 0 ? 'warning' : 'pass';
      monitorCheck.message =
        triggeredGroups.length > 0
          ? `${triggeredGroups.length} failure spike group(s) triggered thresholds.`
          : 'No failure spikes detected in monitoring window.';

      const topGroups = triggeredGroups
        .slice(0, 3)
        .map((group: Record<string, unknown>) => {
          const platform = typeof group.platform === 'string' ? group.platform : 'unknown';
          const errorClass = typeof group.errorClass === 'string' ? group.errorClass : 'unknown';
          const count = typeof group.count === 'number' ? group.count : 0;
          return `${platform}:${errorClass}=${count}`;
        });
      if (topGroups.length > 0) {
        monitorCheck.details = `Top groups: ${topGroups.join(' • ')}`;
      }
    } catch (error) {
      monitorCheck.status = 'fail';
      monitorCheck.message = 'Publish failure monitor check failed';
      monitorCheck.details = error instanceof Error ? error.message : String(error);
    }
    newChecks.push(monitorCheck);

    // 7. Check user management access
    const userMgmtCheck: HealthCheck = {
      name: 'User Management Access',
      status: 'checking',
      message: 'Testing user management access...',
      icon: Users,
    };

    try {
      const { data, error } = await supabase.from('profiles').select('id, role, email').limit(5);

      if (error) throw error;

      userMgmtCheck.status = 'pass';
      userMgmtCheck.message = 'User management access working';
      userMgmtCheck.details = `Can access ${data?.length || 0} user profiles`;
    } catch (error) {
      userMgmtCheck.status = 'fail';
      userMgmtCheck.message = 'User management access failed';
      userMgmtCheck.details = error instanceof Error ? error.message : String(error);
    }
    newChecks.push(userMgmtCheck);

    setChecks(newChecks);
    setIsRunning(false);
  }, [user, userProfile, session?.access_token, isAdmin]);

  useEffect(() => {
    if (!session?.access_token || !isAdmin) {
      return;
    }
    runHealthChecks();
  }, [runHealthChecks, session?.access_token, isAdmin]);

  const getStatusColor = (status: HealthCheck['status']) => {
    switch (status) {
      case 'pass':
        return 'text-green-600';
      case 'fail':
        return 'text-red-600';
      case 'warning':
        return 'text-yellow-600';
      default:
        return 'text-gray-600';
    }
  };

  const getStatusIcon = (status: HealthCheck['status']) => {
    switch (status) {
      case 'pass':
        return CheckCircle;
      case 'fail':
        return XCircle;
      case 'warning':
        return AlertTriangle;
      default:
        return Loader2;
    }
  };

  const getStatusBadge = (status: HealthCheck['status']) => {
    switch (status) {
      case 'pass':
        return (
          <Badge variant="default" className="bg-green-100 text-green-800">
            Pass
          </Badge>
        );
      case 'fail':
        return <Badge variant="destructive">Fail</Badge>;
      case 'warning':
        return (
          <Badge variant="secondary" className="bg-yellow-100 text-yellow-800">
            Warning
          </Badge>
        );
      default:
        return <Badge variant="outline">Checking...</Badge>;
    }
  };

  const passedChecks = checks.filter((c) => c.status === 'pass').length;
  const failedChecks = checks.filter((c) => c.status === 'fail').length;
  const totalChecks = checks.length;

  if (!session?.access_token) {
    return (
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Admin System Health Check
          </CardTitle>
          <CardDescription>Sign in to verify admin system health checks.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (!isAdmin) {
    return (
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Admin System Health Check
          </CardTitle>
          <CardDescription>Admin privileges required to run health checks.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" />
          Admin System Health Check
        </CardTitle>
        <CardDescription>Verify all admin functionality is working correctly</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            {passedChecks}/{totalChecks} checks passed
            {failedChecks > 0 && ` • ${failedChecks} failed`}
          </div>
          <Button onClick={runHealthChecks} disabled={isRunning} size="sm" variant="outline">
            {isRunning ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Running...
              </>
            ) : (
              'Run Check'
            )}
          </Button>
        </div>

        <div className="space-y-3">
          {checks.map((check, index) => {
            const StatusIcon = getStatusIcon(check.status);

            return (
              <div key={index} className="flex items-start gap-3 p-3 border rounded-lg">
                <check.icon className="h-5 w-5 mt-0.5 text-muted-foreground" />
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h4 className="font-medium">{check.name}</h4>
                    {getStatusBadge(check.status)}
                  </div>
                  <p className="text-sm text-muted-foreground">{check.message}</p>
                  {check.details && (
                    <p className="text-xs text-muted-foreground bg-muted p-2 rounded">
                      {check.details}
                    </p>
                  )}
                </div>
                <StatusIcon
                  className={`h-5 w-5 ${getStatusColor(check.status)} ${check.status === 'checking' ? 'animate-spin' : ''}`}
                />
              </div>
            );
          })}
        </div>

        {failedChecks > 0 && (
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              {failedChecks} system check{failedChecks > 1 ? 's' : ''} failed. Some admin
              functionality may not work correctly.
            </AlertDescription>
          </Alert>
        )}

        {passedChecks === totalChecks && totalChecks > 0 && (
          <Alert>
            <CheckCircle className="h-4 w-4" />
            <AlertDescription>
              All system checks passed! Admin functionality is working correctly.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
};
