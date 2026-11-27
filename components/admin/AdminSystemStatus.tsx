import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Activity,
  Database,
  Wifi,
  Server,
  CheckCircle,
  AlertTriangle,
  XCircle,
  Clock,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';

interface SystemHealth {
  database: 'healthy' | 'warning' | 'error';
  api: 'healthy' | 'warning' | 'error';
  storage: 'healthy' | 'warning' | 'error';
  realtime: 'healthy' | 'warning' | 'error';
  lastChecked: Date;
}

interface ActivityLog {
  id: string;
  type: string;
  description: string;
  timestamp: Date;
  severity: 'info' | 'warning' | 'error';
}

export function AdminSystemStatus() {
  const { session, userProfile } = useAuth();
  const [systemHealth, setSystemHealth] = useState<SystemHealth>({
    database: 'healthy',
    api: 'healthy',
    storage: 'healthy',
    realtime: 'healthy',
    lastChecked: new Date(),
  });
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'sub_admin';
  const checkSystemHealth = useCallback(async () => {
    if (!session?.access_token || !isAdmin) {
      setLoading(false);
      setConnected(false);
      setError(isAdmin ? null : 'Admin access required to view system status.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Test database connectivity
      const dbTest = await supabase.from('profiles').select('id').limit(1);
      if (dbTest.error && (dbTest.error as { code?: string }).code === '42501') {
        setError('Permission denied while checking database status.');
        setConnected(false);
        setSystemHealth((prev) => ({
          ...prev,
          database: 'warning',
          api: 'warning',
          lastChecked: new Date(),
        }));
        return;
      }
      const databaseHealth = dbTest.error ? 'error' : 'healthy';

      // Test storage connectivity
      const storageTest = await supabase.storage.from('avatars').list('', { limit: 1 });
      const storageHealth = storageTest.error ? 'warning' : 'healthy';

      // Test realtime connectivity
      const realtimeTest = supabase.realtime.isConnected();
      const realtimeHealth = realtimeTest ? 'healthy' : 'warning';

      setSystemHealth({
        database: databaseHealth,
        api: 'healthy', // API is working if we can make these calls
        storage: storageHealth,
        realtime: realtimeHealth,
        lastChecked: new Date(),
      });

      setConnected(true);

      // Generate mock activity logs (in real app, these would come from actual system logs)
      const mockLogs: ActivityLog[] = [
        {
          id: '1',
          type: 'User Registration',
          description: 'New user registered successfully',
          timestamp: new Date(Date.now() - 5 * 60000),
          severity: 'info',
        },
        {
          id: '2',
          type: 'Ad Approval',
          description: 'Admin approved 3 pending ads',
          timestamp: new Date(Date.now() - 15 * 60000),
          severity: 'info',
        },
        {
          id: '3',
          type: 'Payment Processing',
          description: 'Payment gateway processed $150 in subscriptions',
          timestamp: new Date(Date.now() - 30 * 60000),
          severity: 'info',
        },
        {
          id: '4',
          type: 'System Backup',
          description: 'Daily database backup completed',
          timestamp: new Date(Date.now() - 60 * 60000),
          severity: 'info',
        },
      ];

      setActivityLogs(mockLogs);
    } catch (error) {
      console.error('Error checking system health:', error);
      setError(error instanceof Error ? error.message : 'Failed to check system health.');
      setSystemHealth((prev) => ({
        ...prev,
        database: 'error',
        api: 'error',
        lastChecked: new Date(),
      }));
      setConnected(false);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, isAdmin]);

  useEffect(() => {
    if (!session?.access_token || !isAdmin) {
      setLoading(false);
      setConnected(false);
      return;
    }

    checkSystemHealth();
    const interval = setInterval(checkSystemHealth, 30000); // Check every 30 seconds

    return () => clearInterval(interval);
  }, [checkSystemHealth, session?.access_token, isAdmin]);

  const getHealthIcon = (status: string) => {
    switch (status) {
      case 'healthy':
        return <CheckCircle className="h-4 w-4 text-success" />;
      case 'warning':
        return <AlertTriangle className="h-4 w-4 text-warning" />;
      case 'error':
        return <XCircle className="h-4 w-4 text-destructive" />;
      default:
        return <Activity className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const getHealthBadge = (status: string) => {
    switch (status) {
      case 'healthy':
        return (
          <Badge variant="default" className="bg-success text-success-foreground">
            Healthy
          </Badge>
        );
      case 'warning':
        return (
          <Badge variant="secondary" className="bg-warning text-warning-foreground">
            Warning
          </Badge>
        );
      case 'error':
        return <Badge variant="destructive">Error</Badge>;
      default:
        return <Badge variant="outline">Unknown</Badge>;
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'info':
        return <CheckCircle className="h-3 w-3 text-primary" />;
      case 'warning':
        return <AlertTriangle className="h-3 w-3 text-warning" />;
      case 'error':
        return <XCircle className="h-3 w-3 text-destructive" />;
      default:
        return <Activity className="h-3 w-3 text-muted-foreground" />;
    }
  };

  const formatTimestamp = (timestamp: Date) => {
    const now = new Date();
    const diff = now.getTime() - timestamp.getTime();
    const minutes = Math.floor(diff / 60000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return timestamp.toLocaleDateString();
  };

  if (!session?.access_token || !isAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            System Health
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Admin access required to view system status.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            System Health
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{error}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* System Health Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5" />
            System Health
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Connection Status */}
            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div className="flex items-center gap-3">
                <Wifi className={`h-5 w-5 ${connected ? 'text-success' : 'text-destructive'}`} />
                <span className="font-medium">Connection Status</span>
              </div>
              <Badge variant={connected ? 'default' : 'destructive'}>
                {connected ? 'Connected' : 'Disconnected'}
              </Badge>
            </div>

            {/* Individual Service Status */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Database className="h-4 w-4" />
                  <span>Database</span>
                </div>
                <div className="flex items-center gap-2">
                  {getHealthIcon(systemHealth.database)}
                  {getHealthBadge(systemHealth.database)}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Activity className="h-4 w-4" />
                  <span>API Services</span>
                </div>
                <div className="flex items-center gap-2">
                  {getHealthIcon(systemHealth.api)}
                  {getHealthBadge(systemHealth.api)}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Server className="h-4 w-4" />
                  <span>File Storage</span>
                </div>
                <div className="flex items-center gap-2">
                  {getHealthIcon(systemHealth.storage)}
                  {getHealthBadge(systemHealth.storage)}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Wifi className="h-4 w-4" />
                  <span>Real-time Services</span>
                </div>
                <div className="flex items-center gap-2">
                  {getHealthIcon(systemHealth.realtime)}
                  {getHealthBadge(systemHealth.realtime)}
                </div>
              </div>
            </div>

            {/* Last Checked */}
            <div className="pt-3 border-t">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="h-4 w-4" />
                Last checked: {systemHealth.lastChecked.toLocaleTimeString()}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-5 w-5" />
            Recent System Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {loading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex items-start gap-3 animate-pulse">
                    <div className="h-4 w-4 bg-muted rounded" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-muted rounded w-3/4" />
                      <div className="h-3 bg-muted rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : activityLogs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No recent activity</p>
            ) : (
              activityLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3">
                  {getSeverityIcon(log.severity)}
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">{log.type}</p>
                      <span className="text-xs text-muted-foreground">
                        {formatTimestamp(log.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{log.description}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
