import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Activity, CheckCircle, XCircle, Clock, AlertTriangle, RefreshCw, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';

interface PublicationMetadata {
  published_url?: string;
  performance?: {
    impressions?: number;
    clicks?: number;
    cost?: number;
    [key: string]: number | undefined;
  };
  [key: string]: unknown;
}

interface PublishingLog {
  id: string;
  ad_id: string;
  platform: string;
  status: 'pending' | 'publishing' | 'published' | 'failed' | 'paused' | 'expired';
  published_at: string | null;
  expires_at: string | null;
  platform_ad_id: string | null;
  platform_campaign_id: string | null;
  error_message: string | null;
  metadata: PublicationMetadata | null;
  created_at: string;
  updated_at: string;
  ads: {
    title: string;
    user_id: string;
    profiles: {
      first_name: string;
      last_name: string;
      email: string;
    };
  };
}

export const AdminPublishingLog = () => {
  const [logs, setLogs] = useState<PublishingLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('all');
  const { session } = useAuth();

  const fetchLogs = useCallback(async () => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('ad_platform_publications')
        .select(
          `
          *,
          ads (
            title,
            user_id,
            profiles (
              first_name,
              last_name,
              email
            )
          )
        `,
        )
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;
      setLogs(data || []);
    } catch (error) {
      console.error('Error fetching publishing logs:', error);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    if (!session?.access_token) {
      setLoading(false);
      return;
    }

    fetchLogs();

    const channel = supabase
      .channel('publishing-log-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'ad_platform_publications',
        },
        () => {
          fetchLogs();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, fetchLogs]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'published':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'failed':
        return <XCircle className="w-4 h-4 text-red-600" />;
      case 'publishing':
        return <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />;
      case 'pending':
        return <Clock className="w-4 h-4 text-yellow-600" />;
      case 'paused':
        return <AlertTriangle className="w-4 h-4 text-orange-600" />;
      case 'expired':
        return <XCircle className="w-4 h-4 text-gray-600" />;
      default:
        return <Activity className="w-4 h-4 text-gray-600" />;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants = {
      published: 'bg-green-100 text-green-800',
      failed: 'bg-red-100 text-red-800',
      publishing: 'bg-blue-100 text-blue-800',
      pending: 'bg-yellow-100 text-yellow-800',
      paused: 'bg-orange-100 text-orange-800',
      expired: 'bg-gray-100 text-gray-800',
    };

    return (
      <Badge className={variants[status as keyof typeof variants] || 'bg-gray-100 text-gray-800'}>
        {status}
      </Badge>
    );
  };

  const getPlatformIcon = (platform: string) => {
    const icons = {
      google_ads: '🔍',
      facebook_ads: '📘',
      instagram_ads: '📸',
      tiktok_ads: '🎵',
      youtube_ads: '🎥',
    };
    return icons[platform as keyof typeof icons] || '📢';
  };

  const filteredLogs = logs.filter((log) => {
    if (filter === 'all') return true;
    return log.status === filter;
  });

  const statusCounts = logs.reduce(
    (acc, log) => {
      acc[log.status] = (acc[log.status] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Publishing Activity Log
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="w-6 h-6 animate-spin" />
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Activity className="w-5 h-5" />
            Publishing Activity Log
          </CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            className="flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </Button>
        </div>

        <div className="flex gap-2 mt-4">
          <Button
            variant={filter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter('all')}
          >
            All ({logs.length})
          </Button>
          {Object.entries(statusCounts).map(([status, count]) => (
            <Button
              key={status}
              variant={filter === status ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilter(status)}
              className="flex items-center gap-1"
            >
              {getStatusIcon(status)}
              {status} ({count})
            </Button>
          ))}
        </div>
      </CardHeader>

      <CardContent>
        <ScrollArea className="h-[500px]">
          <div className="space-y-4">
            {filteredLogs.length > 0 ? (
              filteredLogs.map((log) => (
                <Card key={log.id} className="border-l-4 border-l-primary/20">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl">{getPlatformIcon(log.platform)}</span>
                        <div>
                          <h4 className="font-medium text-sm">{log.ads.title}</h4>
                          <p className="text-xs text-muted-foreground">
                            {log.ads.profiles.first_name} {log.ads.profiles.last_name} •{' '}
                            {log.ads.profiles.email}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        {getStatusBadge(log.status)}
                        <p className="text-xs text-muted-foreground mt-1">
                          {format(new Date(log.created_at), 'MMM d, yyyy HH:mm')}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Platform:</span>
                        <p className="font-medium capitalize">{log.platform.replace('_', ' ')}</p>
                      </div>
                      {log.platform_campaign_id && (
                        <div>
                          <span className="text-muted-foreground">Campaign ID:</span>
                          <p className="font-mono text-xs">{log.platform_campaign_id}</p>
                        </div>
                      )}
                      {log.published_at && (
                        <div>
                          <span className="text-muted-foreground">Published:</span>
                          <p className="font-medium">
                            {format(new Date(log.published_at), 'MMM d, HH:mm')}
                          </p>
                        </div>
                      )}
                      {log.expires_at && (
                        <div>
                          <span className="text-muted-foreground">Expires:</span>
                          <p className="font-medium">
                            {format(new Date(log.expires_at), 'MMM d, yyyy')}
                          </p>
                        </div>
                      )}
                    </div>

                    {log.error_message && (
                      <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-red-600 mt-0.5 flex-shrink-0" />
                          <div>
                            <p className="text-sm font-medium text-red-800">Error Details</p>
                            <p className="text-xs text-red-700 mt-1">{log.error_message}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <div className="mt-3 text-xs">
                        <Accordion type="single" collapsible>
                          <AccordionItem value={`technical-${log.id}`}>
                            <AccordionTrigger className="py-1 text-muted-foreground hover:no-underline">
                              <span className="flex items-center gap-1">
                                <Eye className="w-3 h-3" />
                                Technical Details
                              </span>
                            </AccordionTrigger>
                            <AccordionContent>
                              <pre className="mt-2 overflow-auto rounded bg-muted p-2 text-xs">
                                {JSON.stringify(log.metadata, null, 2)}
                              </pre>
                            </AccordionContent>
                          </AccordionItem>
                        </Accordion>
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            ) : (
              <div className="text-center py-8">
                <Activity className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-medium mb-2">No publishing activity</h3>
                <p className="text-muted-foreground">
                  {filter === 'all'
                    ? 'No ads have been published to platforms yet.'
                    : `No ${filter} publications found.`}
                </p>
              </div>
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
