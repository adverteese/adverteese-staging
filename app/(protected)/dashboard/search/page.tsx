'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from '@/lib/navigation';
import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { supabase } from '@/integrations/supabase/client';
import type { AppProtectedDashboardSearchPageAd as Ad, AppProtectedDashboardSearchPageUserProfile as UserProfile, AppProtectedDashboardSearchPageDeviceAnalytics as DeviceAnalytics } from '@/types/pages/protected-dashboard';


const SearchResults = () => {
  const [searchParams] = useSearchParams();
  const query = searchParams.get('query') || '';
  const [ads, setAds] = useState<Ad[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [analytics, setAnalytics] = useState<DeviceAnalytics[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchResults = async () => {
      if (!query) return;
      setLoading(true);
      const [adsRes, usersRes, analyticsRes] = await Promise.all([
        supabase.from('ads').select('id, title, description').ilike('title', `%${query}%`),
        supabase
          .from('advertiser_profiles')
          .select('id, first_name, last_name, email')
          .or(`first_name.ilike.%${query}%,last_name.ilike.%${query}%,email.ilike.%${query}%`),
        supabase
          .from('device_analytics')
          .select('id, device_type, browser')
          .or(`device_type.ilike.%${query}%,browser.ilike.%${query}%`),
      ]);

      setAds(adsRes.data || []);
      setUsers(usersRes.data || []);
      setAnalytics(analyticsRes.data || []);
      setLoading(false);
    };

    fetchResults();
  }, [query]);

  return (
    <DashboardLayout title="Search Results" subtitle={query ? `Results for "${query}"` : undefined}>
      <div className="space-y-8">
        {loading && <p>Loading results...</p>}

        {!loading && (
          <>
            <section>
              <h2 className="text-lg font-semibold mb-2">Ads</h2>
              {ads.length ? (
                <ul className="space-y-2">
                  {ads.map((ad) => (
                    <li key={ad.id} className="p-3 rounded-md bg-card border border-border">
                      <p className="font-medium">{ad.title}</p>
                      {ad.description && (
                        <p className="text-sm text-muted-foreground truncate">{ad.description}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No ads found.</p>
              )}
            </section>

            <section>
              <h2 className="text-lg font-semibold mb-2">Users</h2>
              {users.length ? (
                <ul className="space-y-2">
                  {users.map((user) => (
                    <li key={user.id} className="p-3 rounded-md bg-card border border-border">
                      <p className="font-medium">
                        {user.first_name} {user.last_name}
                      </p>
                      <p className="text-sm text-muted-foreground">{user.email}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No users found.</p>
              )}
            </section>

            <section>
              <h2 className="text-lg font-semibold mb-2">Analytics</h2>
              {analytics.length ? (
                <ul className="space-y-2">
                  {analytics.map((item) => (
                    <li key={item.id} className="p-3 rounded-md bg-card border border-border">
                      <p className="font-medium">{item.device_type}</p>
                      {item.browser && (
                        <p className="text-sm text-muted-foreground">{item.browser}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No analytics data found.</p>
              )}
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
};

export default SearchResults;

