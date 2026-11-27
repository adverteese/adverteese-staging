import type { Database } from '@/integrations/supabase/types';
import type { PlatformMetricSnapshot } from '@/utils/platformMetrics';

export type PublishingPlatform = Database['public']['Enums']['publishing_platform'];
export type PublicationStatus = Database['public']['Enums']['publication_status'];

export interface AdPlatformPublication {
  id: string;
  ad_id: string;
  platform: PublishingPlatform;
  status: PublicationStatus;
  platform_ad_id: string | null;
  platform_campaign_id: string | null;
  published_at: string | null;
  expires_at: string | null;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  latestMetrics?: PlatformMetricSnapshot | null;
}
