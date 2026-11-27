import type { SystemSettings } from '@/types/system-settings';

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '12.2.12 (cd3cf9e)';
  };
  public: {
    Tables: {
      activity_logs: {
        Row: {
          city: string | null;
          country: string | null;
          created_at: string;
          event_type: string;
          id: string;
          ip_address: unknown | null;
          metadata: Json | null;
          resource_id: string | null;
          resource_type: string | null;
          session_id: string | null;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          city?: string | null;
          country?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          ip_address?: unknown | null;
          metadata?: Json | null;
          resource_id?: string | null;
          resource_type?: string | null;
          session_id?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          city?: string | null;
          country?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          ip_address?: unknown | null;
          metadata?: Json | null;
          resource_id?: string | null;
          resource_type?: string | null;
          session_id?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      ai_credit_ledger: {
        Row: {
          amount: number;
          created_at: string;
          credit_type: 'text' | 'image' | 'video';
          description: string | null;
          id: string;
          subscription_id: string | null;
          user_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          credit_type: 'text' | 'image' | 'video';
          description?: string | null;
          id?: string;
          subscription_id?: string | null;
          user_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          credit_type?: 'text' | 'image' | 'video';
          description?: string | null;
          id?: string;
          subscription_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_credit_ledger_subscription_id_fkey';
            columns: ['subscription_id'];
            isOneToOne: false;
            referencedRelation: 'user_subscriptions';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_categories: {
        Row: {
          category_type: 'ad' | 'blog';
          created_at: string;
          description: string | null;
          id: string;
          is_active: boolean;
          name: string;
          parent_id: string | null;
          slug: string;
        };
        Insert: {
          category_type?: 'ad' | 'blog';
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name: string;
          parent_id?: string | null;
          slug: string;
        };
        Update: {
          category_type?: 'ad' | 'blog';
          created_at?: string;
          description?: string | null;
          id?: string;
          is_active?: boolean;
          name?: string;
          parent_id?: string | null;
          slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_categories_parent_id_fkey';
            columns: ['parent_id'];
            isOneToOne: false;
            referencedRelation: 'ad_categories';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_images: {
        Row: {
          ad_id: string;
          bucket: 'ad-images' | 'ad-videos';
          created_at: string;
          display_order: number;
          file_size: number | null;
          id: string;
          image_url: string;
          is_primary: boolean;
          media_type: 'image' | 'video';
          metadata: Json;
          mime_type: string | null;
        };
        Insert: {
          ad_id: string;
          bucket?: 'ad-images' | 'ad-videos';
          created_at?: string;
          display_order?: number;
          file_size?: number | null;
          id?: string;
          image_url: string;
          is_primary?: boolean;
          media_type?: 'image' | 'video';
          metadata?: Json;
          mime_type?: string | null;
        };
        Update: {
          ad_id?: string;
          bucket?: 'ad-images' | 'ad-videos';
          created_at?: string;
          display_order?: number;
          file_size?: number | null;
          id?: string;
          image_url?: string;
          is_primary?: boolean;
          media_type?: 'image' | 'video';
          metadata?: Json;
          mime_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_images_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_performance_metrics: {
        Row: {
          ad_id: string;
          bounce_rate: number | null;
          clicks_count: number | null;
          conversions_count: number | null;
          created_at: string;
          date: string;
          id: string;
          session_duration_avg: number | null;
          unique_viewers: number | null;
          updated_at: string;
          views_count: number | null;
        };
        Insert: {
          ad_id: string;
          bounce_rate?: number | null;
          clicks_count?: number | null;
          conversions_count?: number | null;
          created_at?: string;
          date?: string;
          id?: string;
          session_duration_avg?: number | null;
          unique_viewers?: number | null;
          updated_at?: string;
          views_count?: number | null;
        };
        Update: {
          ad_id?: string;
          bounce_rate?: number | null;
          clicks_count?: number | null;
          conversions_count?: number | null;
          created_at?: string;
          date?: string;
          id?: string;
          session_duration_avg?: number | null;
          unique_viewers?: number | null;
          updated_at?: string;
          views_count?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_performance_metrics_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_platform_metrics: {
        Row: {
          id: string;
          ad_id: string;
          publication_id: string;
          platform: Database['public']['Enums']['publishing_platform'];
          impressions: number | null;
          clicks: number | null;
          spend: number | null;
          revenue: number | null;
          conversions: number | null;
          reach: number | null;
          ctr: number | null;
          cpc: number | null;
          additional_metrics: Json | null;
          fetched_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          ad_id: string;
          publication_id: string;
          platform: Database['public']['Enums']['publishing_platform'];
          impressions?: number | null;
          clicks?: number | null;
          spend?: number | null;
          revenue?: number | null;
          conversions?: number | null;
          reach?: number | null;
          ctr?: number | null;
          cpc?: number | null;
          additional_metrics?: Json | null;
          fetched_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          ad_id?: string;
          publication_id?: string;
          platform?: Database['public']['Enums']['publishing_platform'];
          impressions?: number | null;
          clicks?: number | null;
          spend?: number | null;
          revenue?: number | null;
          conversions?: number | null;
          reach?: number | null;
          ctr?: number | null;
          cpc?: number | null;
          additional_metrics?: Json | null;
          fetched_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_platform_metrics_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ad_platform_metrics_publication_id_fkey';
            columns: ['publication_id'];
            isOneToOne: false;
            referencedRelation: 'ad_platform_publications';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_platform_demographics_current: {
        Row: {
          id: string;
          publication_id: string;
          ad_id: string;
          platform: Database['public']['Enums']['publishing_platform'];
          dimension: string;
          bucket: string;
          impressions: number;
          clicks: number;
          spend: number;
          reach: number;
          fetched_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          publication_id: string;
          ad_id: string;
          platform: Database['public']['Enums']['publishing_platform'];
          dimension: string;
          bucket: string;
          impressions?: number;
          clicks?: number;
          spend?: number;
          reach?: number;
          fetched_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          publication_id?: string;
          ad_id?: string;
          platform?: Database['public']['Enums']['publishing_platform'];
          dimension?: string;
          bucket?: string;
          impressions?: number;
          clicks?: number;
          spend?: number;
          reach?: number;
          fetched_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      ad_platform_publications: {
        Row: {
          ad_id: string;
          created_at: string;
          error_message: string | null;
          expires_at: string | null;
          id: string;
          metadata: Json | null;
          platform: Database['public']['Enums']['publishing_platform'];
          platform_ad_id: string | null;
          platform_campaign_id: string | null;
          published_at: string | null;
          status: Database['public']['Enums']['publication_status'];
          updated_at: string;
          objective: Database['public']['Enums']['campaign_objective'] | null;
        };
        Insert: {
          ad_id: string;
          created_at?: string;
          error_message?: string | null;
          expires_at?: string | null;
          id?: string;
          metadata?: Json | null;
          platform: Database['public']['Enums']['publishing_platform'];
          platform_ad_id?: string | null;
          platform_campaign_id?: string | null;
          published_at?: string | null;
          status?: Database['public']['Enums']['publication_status'];
          updated_at?: string;
          objective?: Database['public']['Enums']['campaign_objective'] | null;
        };
        Update: {
          ad_id?: string;
          created_at?: string;
          error_message?: string | null;
          expires_at?: string | null;
          id?: string;
          metadata?: Json | null;
          platform?: Database['public']['Enums']['publishing_platform'];
          platform_ad_id?: string | null;
          platform_campaign_id?: string | null;
          published_at?: string | null;
          status?: Database['public']['Enums']['publication_status'];
          updated_at?: string;
          objective?: Database['public']['Enums']['campaign_objective'] | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_platform_publications_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_targeting_scaffolds: {
        Row: {
          id: string;
          ad_id: string;
          scaffold: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          ad_id: string;
          scaffold: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          ad_id?: string;
          scaffold?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_targeting_scaffolds_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      admin_action_audit: {
        Row: {
          action_type: string;
          admin_user_id: string;
          created_at: string;
          id: string;
          ip_address: unknown | null;
          new_values: Json | null;
          previous_values: Json | null;
          requires_verification: boolean | null;
          target_id: string | null;
          target_resource: string | null;
          user_agent: string | null;
          verified_at: string | null;
        };
        Insert: {
          action_type: string;
          admin_user_id: string;
          created_at?: string;
          id?: string;
          ip_address?: unknown | null;
          new_values?: Json | null;
          previous_values?: Json | null;
          requires_verification?: boolean | null;
          target_id?: string | null;
          target_resource?: string | null;
          user_agent?: string | null;
          verified_at?: string | null;
        };
        Update: {
          action_type?: string;
          admin_user_id?: string;
          created_at?: string;
          id?: string;
          ip_address?: unknown | null;
          new_values?: Json | null;
          previous_values?: Json | null;
          requires_verification?: boolean | null;
          target_id?: string | null;
          target_resource?: string | null;
          user_agent?: string | null;
          verified_at?: string | null;
        };
        Relationships: [];
      };
      admin_notifications: {
        Row: {
          id: string;
          timestamp: string;
          read: boolean;
          type: string;
          title: string;
          message: string;
          priority: string;
          metadata: Json | null;
        };
        Insert: {
          id?: string;
          timestamp?: string;
          read?: boolean;
          type: string;
          title: string;
          message: string;
          priority?: string;
          metadata?: Json | null;
        };
        Update: {
          id?: string;
          timestamp?: string;
          read?: boolean;
          type?: string;
          title?: string;
          message?: string;
          priority?: string;
          metadata?: Json | null;
        };
        Relationships: [];
      };
      ads: {
        Row: {
          admin_override_expiry: boolean;
          business_hours: Json | null;
          category_id: string | null;
          clicks_count: number;
          created_at: string;
          cta_text: string | null;
          cta_url: string | null;
          currency_used: string | null;
          description: string;
          duration_days: number | null;
          expires_at: string | null;
          featured_days: number | null;
          featured_payment_reference: string | null;
          featured_payment_status: Database['public']['Enums']['payment_status'] | null;
          featured_purchased_at: string | null;
          featured_until: string | null;
          id: string;
          image_url: string | null;
          is_ai_generated: boolean;
          is_featured: boolean;
          price_paid: number | null;
          publishing_platforms: Database['public']['Enums']['publishing_platform'][] | null;
          objective: Database['public']['Enums']['campaign_objective'];
          rejection_reason: string | null;
          services: string[] | null;
          social_links: Json | null;
          template_id: string | null;
          template_media_preview: Json;
          status: Database['public']['Enums']['ad_status'];
          target_audience: string | null;
          budget: number | null;
          audience_demographics: string | null;
          target_platform: string | null;
          title: string;
          unique_slug: string;
          updated_at: string;
          user_id: string;
          views_count: number;
          show_audience_label: boolean;
          audience_label_consent_at: string | null;
          audience_label: string | null;
        };
        Insert: {
          admin_override_expiry?: boolean;
          business_hours?: Json | null;
          category_id?: string | null;
          clicks_count?: number;
          created_at?: string;
          cta_text?: string | null;
          cta_url?: string | null;
          currency_used?: string | null;
          description: string;
          duration_days?: number | null;
          expires_at?: string | null;
          featured_days?: number | null;
          featured_payment_reference?: string | null;
          featured_payment_status?: Database['public']['Enums']['payment_status'] | null;
          featured_purchased_at?: string | null;
          featured_until?: string | null;
          id?: string;
          image_url?: string | null;
          is_ai_generated?: boolean;
          is_featured?: boolean;
          price_paid?: number | null;
          publishing_platforms?: Database['public']['Enums']['publishing_platform'][] | null;
          objective?: Database['public']['Enums']['campaign_objective'];
          rejection_reason?: string | null;
          services?: string[] | null;
          social_links?: Json | null;
          template_id?: string | null;
          template_media_preview?: Json;
          status?: Database['public']['Enums']['ad_status'];
          target_audience?: string | null;
          budget?: number | null;
          audience_demographics?: string | null;
          target_platform?: string | null;
          title: string;
          unique_slug: string;
          updated_at?: string;
          user_id: string;
          views_count?: number;
          show_audience_label?: boolean;
          audience_label_consent_at?: string | null;
          audience_label?: string | null;
        };
        Update: {
          admin_override_expiry?: boolean;
          business_hours?: Json | null;
          category_id?: string | null;
          clicks_count?: number;
          created_at?: string;
          cta_text?: string | null;
          cta_url?: string | null;
          currency_used?: string | null;
          description?: string;
          duration_days?: number | null;
          expires_at?: string | null;
          featured_days?: number | null;
          featured_payment_reference?: string | null;
          featured_payment_status?: Database['public']['Enums']['payment_status'] | null;
          featured_purchased_at?: string | null;
          featured_until?: string | null;
          id?: string;
          image_url?: string | null;
          is_ai_generated?: boolean;
          is_featured?: boolean;
          price_paid?: number | null;
          publishing_platforms?: Database['public']['Enums']['publishing_platform'][] | null;
          objective?: Database['public']['Enums']['campaign_objective'];
          rejection_reason?: string | null;
          services?: string[] | null;
          social_links?: Json | null;
          template_id?: string | null;
          template_media_preview?: Json;
          status?: Database['public']['Enums']['ad_status'];
          target_audience?: string | null;
          budget?: number | null;
          audience_demographics?: string | null;
          target_platform?: string | null;
          title?: string;
          unique_slug?: string;
          updated_at?: string;
          user_id?: string;
          views_count?: number;
          show_audience_label?: boolean;
          audience_label_consent_at?: string | null;
          audience_label?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'ads_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'ad_categories';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'ads_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      announcements: {
        Row: {
          id: string;
          title: string;
          content: string;
          type: string;
          is_active: boolean;
          starts_at: string | null;
          ends_at: string | null;
          target_audience: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          content: string;
          type?: string;
          is_active?: boolean;
          starts_at?: string | null;
          ends_at?: string | null;
          target_audience?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          content?: string;
          type?: string;
          is_active?: boolean;
          starts_at?: string | null;
          ends_at?: string | null;
          target_audience?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      blog_post_tags: {
        Row: {
          created_at: string;
          id: string;
          post_id: string;
          tag_name: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          post_id: string;
          tag_name: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          post_id?: string;
          tag_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'blog_post_tags_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'blog_posts';
            referencedColumns: ['id'];
          },
        ];
      };
      blog_posts: {
        Row: {
          author_id: string;
          category: string | null;
          content: string;
          created_at: string;
          excerpt: string | null;
          featured_image_url: string | null;
          id: string;
          is_featured: boolean;
          is_published: boolean;
          published_at: string | null;
          scheduled_for: string | null;
          slug: string;
          tags: string[] | null;
          title: string;
          updated_at: string;
          views_count: number;
        };
        Insert: {
          author_id: string;
          category?: string | null;
          content: string;
          created_at?: string;
          excerpt?: string | null;
          featured_image_url?: string | null;
          id?: string;
          is_featured?: boolean;
          is_published?: boolean;
          published_at?: string | null;
          scheduled_for?: string | null;
          slug: string;
          tags?: string[] | null;
          title: string;
          updated_at?: string;
          views_count?: number;
        };
        Update: {
          author_id?: string;
          category?: string | null;
          content?: string;
          created_at?: string;
          excerpt?: string | null;
          featured_image_url?: string | null;
          id?: string;
          is_featured?: boolean;
          is_published?: boolean;
          published_at?: string | null;
          scheduled_for?: string | null;
          slug?: string;
          tags?: string[] | null;
          title?: string;
          updated_at?: string;
          views_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'fk_blog_posts_author_id';
            columns: ['author_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['user_id'];
          },
        ];
      };
      content_moderation_log: {
        Row: {
          action_taken: string;
          content_id: string | null;
          content_type: string;
          created_at: string | null;
          id: string;
          moderation_score: number;
          user_id: string | null;
          warnings: string[] | null;
        };
        Insert: {
          action_taken?: string;
          content_id?: string | null;
          content_type: string;
          created_at?: string | null;
          id?: string;
          moderation_score?: number;
          user_id?: string | null;
          warnings?: string[] | null;
        };
        Update: {
          action_taken?: string;
          content_id?: string | null;
          content_type?: string;
          created_at?: string | null;
          id?: string;
          moderation_score?: number;
          user_id?: string | null;
          warnings?: string[] | null;
        };
        Relationships: [];
      };
      conversion_events: {
        Row: {
          ad_id: string | null;
          created_at: string;
          event_data: Json | null;
          funnel_stage: string;
          id: string;
          session_id: string | null;
          user_id: string | null;
        };
        Insert: {
          ad_id?: string | null;
          created_at?: string;
          event_data?: Json | null;
          funnel_stage: string;
          id?: string;
          session_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          ad_id?: string | null;
          created_at?: string;
          event_data?: Json | null;
          funnel_stage?: string;
          id?: string;
          session_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'conversion_events_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      creative_score_history: {
        Row: {
          breakdown: Json;
          created_at: string;
          id: string;
          score: number;
          user_id: string;
        };
        Insert: {
          breakdown: Json;
          created_at?: string;
          id?: string;
          score: number;
          user_id: string;
        };
        Update: {
          breakdown?: Json;
          created_at?: string;
          id?: string;
          score?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      currency_rates: {
        Row: {
          created_at: string;
          from_currency: string;
          id: string;
          rate: number;
          to_currency: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          from_currency: string;
          id?: string;
          rate: number;
          to_currency: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          from_currency?: string;
          id?: string;
          rate?: number;
          to_currency?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      device_analytics: {
        Row: {
          browser: string | null;
          created_at: string;
          device_type: string;
          id: string;
          os: string | null;
          screen_resolution: string | null;
          session_id: string | null;
          user_id: string | null;
          viewport_size: string | null;
        };
        Insert: {
          browser?: string | null;
          created_at?: string;
          device_type: string;
          id?: string;
          os?: string | null;
          screen_resolution?: string | null;
          session_id?: string | null;
          user_id?: string | null;
          viewport_size?: string | null;
        };
        Update: {
          browser?: string | null;
          created_at?: string;
          device_type?: string;
          id?: string;
          os?: string | null;
          screen_resolution?: string | null;
          session_id?: string | null;
          user_id?: string | null;
          viewport_size?: string | null;
        };
        Relationships: [];
      };
      app_feature_switches: {
        Row: { key: string; enabled: boolean; updated_by: string | null; updated_at: string };
        Insert: { key: string; enabled?: boolean; updated_by?: string | null; updated_at?: string };
        Update: { key?: string; enabled?: boolean; updated_by?: string | null; updated_at?: string };
        Relationships: [];
      };
      ad_daily_source_stats: {
        Row: { ad_id: string; day: string; source: string; views: number };
        Insert: { ad_id: string; day: string; source: string; views?: number };
        Update: { ad_id?: string; day?: string; source?: string; views?: number };
        Relationships: [];
      };
      learning_lessons: {
        Row: {
          id: string;
          user_id: string;
          key: string;
          kind: string;
          lesson: string;
          ads_compared: number;
          evidence: Json;
          is_active: boolean;
          use_in_ads: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          key: string;
          kind: string;
          lesson: string;
          ads_compared: number;
          evidence?: Json;
          is_active?: boolean;
          use_in_ads?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          key?: string;
          kind?: string;
          lesson?: string;
          ads_compared?: number;
          evidence?: Json;
          is_active?: boolean;
          use_in_ads?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          ad_id: string;
          content: string;
          created_at: string;
          id: string;
          is_read: boolean;
          recipient_id: string;
          sender_id: string | null;
          sender_email: string | null;
          sender_name: string | null;
          subject: string;
          updated_at: string;
        };
        Insert: {
          ad_id: string;
          content: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          recipient_id: string;
          sender_id?: string | null;
          sender_email?: string | null;
          sender_name?: string | null;
          subject: string;
          updated_at?: string;
        };
        Update: {
          ad_id?: string;
          content?: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          recipient_id?: string;
          sender_id?: string | null;
          sender_email?: string | null;
          sender_name?: string | null;
          subject?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'messages_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_recipient_id_fkey';
            columns: ['recipient_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'messages_sender_id_fkey';
            columns: ['sender_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      newsletter_subscribers: {
        Row: {
          email: string;
          id: string;
          metadata: Json | null;
          source: string | null;
          status: string;
          subscribed_at: string;
          unsubscribed_at: string | null;
        };
        Insert: {
          email: string;
          id?: string;
          metadata?: Json | null;
          source?: string | null;
          status?: string;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
        };
        Update: {
          email?: string;
          id?: string;
          metadata?: Json | null;
          source?: string | null;
          status?: string;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          is_read: boolean;
          metadata: Json | null;
          title: string;
          type: string;
          user_id: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json | null;
          title: string;
          type: string;
          user_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          is_read?: boolean;
          metadata?: Json | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          amount: number;
          created_at: string;
          currency: string;
          gateway_payment_id: string | null;
          id: string;
          metadata: Json | null;
          payment_gateway: string;
          status: Database['public']['Enums']['payment_status'];
          subscription_id: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          currency?: string;
          gateway_payment_id?: string | null;
          id?: string;
          metadata?: Json | null;
          payment_gateway: string;
          status?: Database['public']['Enums']['payment_status'];
          subscription_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          currency?: string;
          gateway_payment_id?: string | null;
          id?: string;
          metadata?: Json | null;
          payment_gateway?: string;
          status?: Database['public']['Enums']['payment_status'];
          subscription_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'payments_subscription_id_fkey';
            columns: ['subscription_id'];
            isOneToOne: false;
            referencedRelation: 'user_subscriptions';
            referencedColumns: ['id'];
          },
        ];
      };
      platform_configurations: {
        Row: {
          access_token: string | null;
          api_key: string | null;
          api_secret: string | null;
          app_id: string | null;
          app_secret: string | null;
          auto_approve_ads: boolean;
          client_id: string | null;
          client_secret: string | null;
          created_at: string;
          credentials_encrypted: boolean | null;
          daily_budget_limit: number;
          developer_token: string | null;
          enabled: boolean;
          error_message: string | null;
          id: string;
          last_credential_rotation: string | null;
          last_test_at: string | null;
          max_campaigns_per_user: number;
          platform: string;
          sandbox_mode: boolean;
          secret: string | null;
          test_status: string | null;
          updated_at: string;
        };
        Insert: {
          access_token?: string | null;
          api_key?: string | null;
          api_secret?: string | null;
          app_id?: string | null;
          app_secret?: string | null;
          auto_approve_ads?: boolean;
          client_id?: string | null;
          client_secret?: string | null;
          created_at?: string;
          credentials_encrypted?: boolean | null;
          daily_budget_limit?: number;
          developer_token?: string | null;
          enabled?: boolean;
          error_message?: string | null;
          id?: string;
          last_credential_rotation?: string | null;
          last_test_at?: string | null;
          max_campaigns_per_user?: number;
          platform: string;
          sandbox_mode?: boolean;
          secret?: string | null;
          test_status?: string | null;
          updated_at?: string;
        };
        Update: {
          access_token?: string | null;
          api_key?: string | null;
          api_secret?: string | null;
          app_id?: string | null;
          app_secret?: string | null;
          auto_approve_ads?: boolean;
          client_id?: string | null;
          client_secret?: string | null;
          created_at?: string;
          credentials_encrypted?: boolean | null;
          daily_budget_limit?: number;
          developer_token?: string | null;
          enabled?: boolean;
          error_message?: string | null;
          id?: string;
          last_credential_rotation?: string | null;
          last_test_at?: string | null;
          max_campaigns_per_user?: number;
          platform?: string;
          sandbox_mode?: boolean;
          secret?: string | null;
          test_status?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      policy_flags: {
        Row: {
          ad_id: string | null;
          created_at: string;
          id: string;
          message: string;
          platform: string | null;
          type: string;
          user_id: string | null;
        };
        Insert: {
          ad_id?: string | null;
          created_at?: string;
          id?: string;
          message: string;
          platform?: string | null;
          type: string;
          user_id?: string | null;
        };
        Update: {
          ad_id?: string | null;
          created_at?: string;
          id?: string;
          message?: string;
          platform?: string | null;
          type?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          email: string;
          first_name: string | null;
          id: string;
          last_name: string | null;
          preferred_currency: string | null;
          preferred_platform: string | null;
          role: Database['public']['Enums']['user_role'];
          two_factor_enabled: boolean;
          tracking_status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          email: string;
          first_name?: string | null;
          id?: string;
          last_name?: string | null;
          preferred_currency?: string | null;
          preferred_platform?: string | null;
          role?: Database['public']['Enums']['user_role'];
          two_factor_enabled?: boolean;
          tracking_status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string;
          first_name?: string | null;
          id?: string;
          last_name?: string | null;
          preferred_currency?: string | null;
          preferred_platform?: string | null;
          role?: Database['public']['Enums']['user_role'];
          two_factor_enabled?: boolean;
          tracking_status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      rate_limits: {
        Row: {
          created_at: string;
          id: string;
          key_identifier: string;
          request_count: number;
          window_start: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          key_identifier: string;
          request_count?: number;
          window_start?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          key_identifier?: string;
          request_count?: number;
          window_start?: string;
        };
        Relationships: [];
      };
      security_audit_log: {
        Row: {
          action: string;
          created_at: string;
          id: string;
          ip_address: unknown | null;
          new_values: Json | null;
          old_values: Json | null;
          resource_id: string | null;
          resource_type: string;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          action: string;
          created_at?: string;
          id?: string;
          ip_address?: unknown | null;
          new_values?: Json | null;
          old_values?: Json | null;
          resource_id?: string | null;
          resource_type: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: string;
          ip_address?: unknown | null;
          new_values?: Json | null;
          old_values?: Json | null;
          resource_id?: string | null;
          resource_type?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      subscription_plans: {
        Row: {
          ad_limit: number;
          advanced_features_enabled: boolean;
          ai_generation_enabled: boolean;
          ai_generation_credits: number;
          ai_credit_cycle: string;
          ai_generation_credits_yearly: number | null;
          allowed_platforms: Database['public']['Enums']['publishing_platform'][] | null;
          base_currency: string | null;
          created_at: string;
          currency: string;
          description: string | null;
          features: Json | null;
          id: string;
          is_active: boolean;
          max_duration_days: number | null;
          max_platforms: number | null;
          name: string;
          platform_support: string[] | null;
          price: number;
          price_yearly: number | null;
          price_gbp: number | null;
          price_yearly_gbp: number | null;
          supports_yearly: boolean;
          tier: Database['public']['Enums']['plan_tier'];
          updated_at: string;
        };
        Insert: {
          ad_limit?: number;
          advanced_features_enabled?: boolean;
          ai_generation_enabled?: boolean;
          ai_generation_credits?: number;
          ai_credit_cycle?: string;
          ai_generation_credits_yearly?: number | null;
          allowed_platforms?: Database['public']['Enums']['publishing_platform'][] | null;
          base_currency?: string | null;
          created_at?: string;
          currency?: string;
          description?: string | null;
          features?: Json | null;
          id?: string;
          is_active?: boolean;
          max_duration_days?: number | null;
          max_platforms?: number | null;
          name: string;
          platform_support?: string[] | null;
          price?: number;
          price_yearly?: number | null;
          price_gbp?: number | null;
          price_yearly_gbp?: number | null;
          supports_yearly?: boolean;
          tier: Database['public']['Enums']['plan_tier'];
          updated_at?: string;
        };
        Update: {
          ad_limit?: number;
          advanced_features_enabled?: boolean;
          ai_generation_enabled?: boolean;
          ai_generation_credits?: number;
          ai_credit_cycle?: string;
          ai_generation_credits_yearly?: number | null;
          allowed_platforms?: Database['public']['Enums']['publishing_platform'][] | null;
          base_currency?: string | null;
          created_at?: string;
          currency?: string;
          description?: string | null;
          features?: Json | null;
          id?: string;
          is_active?: boolean;
          max_duration_days?: number | null;
          max_platforms?: number | null;
          name?: string;
          platform_support?: string[] | null;
          price?: number;
          price_yearly?: number | null;
          price_gbp?: number | null;
          price_yearly_gbp?: number | null;
          supports_yearly?: boolean;
          tier?: Database['public']['Enums']['plan_tier'];
          updated_at?: string;
        };
        Relationships: [];
      };
      support_tickets: {
        Row: {
          id: string;
          user_id: string;
          contact_email: string;
          subject: string;
          description: string;
          category: string;
          priority: string;
          status: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          contact_email: string;
          subject: string;
          description: string;
          category?: string;
          priority?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          contact_email?: string;
          subject?: string;
          description?: string;
          category?: string;
          priority?: string;
          status?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      system_settings: {
        Row: {
          id: number;
          settings: SystemSettings;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          settings: SystemSettings;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          settings?: SystemSettings;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          company: string;
          content: string;
          created_at: string;
          id: string;
          image_url: string | null;
          industry: string | null;
          is_active: boolean;
          is_featured: boolean;
          name: string;
          rating: number;
          results: string | null;
          role: string;
          updated_at: string;
          video_url: string | null;
        };
        Insert: {
          company: string;
          content: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          industry?: string | null;
          is_active?: boolean;
          is_featured?: boolean;
          name: string;
          rating?: number;
          results?: string | null;
          role: string;
          updated_at?: string;
          video_url?: string | null;
        };
        Update: {
          company?: string;
          content?: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          industry?: string | null;
          is_active?: boolean;
          is_featured?: boolean;
          name?: string;
          rating?: number;
          results?: string | null;
          role?: string;
          updated_at?: string;
          video_url?: string | null;
        };
        Relationships: [];
      };
      user_sessions: {
        Row: {
          browser: string | null;
          city: string | null;
          country: string | null;
          device_type: string | null;
          ended_at: string | null;
          id: string;
          ip_address: unknown | null;
          is_active: boolean | null;
          os: string | null;
          page_views: number | null;
          referrer: string | null;
          session_id: string;
          started_at: string;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          browser?: string | null;
          city?: string | null;
          country?: string | null;
          device_type?: string | null;
          ended_at?: string | null;
          id?: string;
          ip_address?: unknown | null;
          is_active?: boolean | null;
          os?: string | null;
          page_views?: number | null;
          referrer?: string | null;
          session_id: string;
          started_at?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          browser?: string | null;
          city?: string | null;
          country?: string | null;
          device_type?: string | null;
          ended_at?: string | null;
          id?: string;
          ip_address?: unknown | null;
          is_active?: boolean | null;
          os?: string | null;
          page_views?: number | null;
          referrer?: string | null;
          session_id?: string;
          started_at?: string;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      user_platform_connections: {
        Row: {
          access_token: string | null;
          account_id: string | null;
          account_name: string | null;
          created_at: string;
          id: string;
          is_default: boolean;
          last_error: string | null;
          last_validated_at: string | null;
          platform: Database['public']['Enums']['publishing_platform'];
          provider_account_id: string | null;
          refresh_token: string | null;
          scopes: string[] | null;
          status: string;
          token_expires_at: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          access_token?: string | null;
          account_id?: string | null;
          account_name?: string | null;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          last_error?: string | null;
          last_validated_at?: string | null;
          platform: Database['public']['Enums']['publishing_platform'];
          provider_account_id?: string | null;
          refresh_token?: string | null;
          scopes?: string[] | null;
          status?: string;
          token_expires_at?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          access_token?: string | null;
          account_id?: string | null;
          account_name?: string | null;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          last_error?: string | null;
          last_validated_at?: string | null;
          platform?: Database['public']['Enums']['publishing_platform'];
          provider_account_id?: string | null;
          refresh_token?: string | null;
          scopes?: string[] | null;
          status?: string;
          token_expires_at?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      user_subscriptions: {
        Row: {
          billing_interval: string;
          created_at: string;
          expires_at: string | null;
          id: string;
          plan_id: string;
          started_at: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          billing_interval?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          plan_id: string;
          started_at?: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          billing_interval?: string;
          created_at?: string;
          expires_at?: string | null;
          id?: string;
          plan_id?: string;
          started_at?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'user_subscriptions_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'subscription_plans';
            referencedColumns: ['id'];
          },
        ];
      };
      user_two_factor_auth: {
        Row: {
          backup_codes: string[] | null;
          created_at: string;
          id: string;
          is_enabled: boolean;
          secret: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          backup_codes?: string[] | null;
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          secret: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          backup_codes?: string[] | null;
          created_at?: string;
          id?: string;
          is_enabled?: boolean;
          secret?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      ad_impact_dataset: {
        Row: {
          ad_id: string | null;
          user_id: string | null;
          created_at: string | null;
          status: Database['public']['Enums']['ad_status'] | null;
          objective: Database['public']['Enums']['campaign_objective'] | null;
          budget: number | null;
          cta_text: string | null;
          has_website: boolean | null;
          is_ai_generated: boolean | null;
          category_id: string | null;
          intended_audience: string | null;
          publishing_platforms: Database['public']['Enums']['publishing_platform'][] | null;
          title_length: number | null;
          description_length: number | null;
          has_video: boolean | null;
          media_count: number | null;
          quality_score: number | null;
          rejection_reason: string | null;
          adverteese_views: number | null;
          adverteese_clicks: number | null;
          adverteese_click_rate: number | null;
          platforms_live: number | null;
          platform_impressions: number | null;
          platform_clicks: number | null;
          platform_spend: number | null;
          platform_conversions: number | null;
          platform_reach: number | null;
          best_platform: string | null;
          ran_on: string | null;
          best_platform_click_rate: number | null;
          tracking_status: string | null;
          principles_applied: string[] | null;
          submitted_at: string | null;
          approved_at: string | null;
          hours_to_approval: number | null;
          times_rejected: number | null;
          edit_count: number | null;
          fields_edited: string[] | null;
          adverteese_views_7d: number | null;
          adverteese_clicks_7d: number | null;
          adverteese_enquiries: number | null;
          adverteese_call_taps: number | null;
          adverteese_email_taps: number | null;
          platforms_failed: number | null;
        };
        Relationships: [];
      };
      ad_platform_metrics_latest: {
        Row: {
          id: string | null;
          publication_id: string | null;
          ad_id: string | null;
          platform: Database['public']['Enums']['publishing_platform'] | null;
          impressions: number | null;
          clicks: number | null;
          spend: number | null;
          revenue: number | null;
          conversions: number | null;
          reach: number | null;
          ctr: number | null;
          cpc: number | null;
          additional_metrics: Json | null;
          fetched_at: string | null;
          created_at: string | null;
        };
        Relationships: [];
      };
      advertiser_profiles: {
        Row: {
          user_id: string | null;
          first_name: string | null;
          last_name: string | null;
          avatar_url: string | null;
          preferred_currency: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      check_ad_publishable: {
        Args: { ad_id: string };
        Returns: boolean;
      };
      enforce_plan_limits: {
        Args: { p_platform_count: number; p_user_id: string };
        Returns: boolean;
      };
      get_active_sessions_count: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      get_current_user_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database['public']['Enums']['user_role'];
      };
      get_security_headers: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      get_today_metrics: {
        Args: { p_user_id?: string };
        Returns: {
          clicks_today: number;
          conversions_today: number;
          views_today: number;
        }[];
      };
      record_ad_source_visit: {
        Args: { p_ad_id: string; p_source: string };
        Returns: undefined;
      };
      record_ad_contact_tap: {
        Args: { p_ad_id: string; p_kind: string };
        Returns: undefined;
      };
      increment_ad_metrics: {
        Args: {
          ad_id: string;
          click_increment?: number;
          view_increment?: number;
        };
        Returns: undefined;
      };
      log_admin_action: {
        Args: {
          p_action_type: string;
          p_new_values?: Json;
          p_previous_values?: Json;
          p_target_id?: string;
          p_target_resource?: string;
        };
        Returns: undefined;
      };
      log_content_moderation: {
        Args: {
          p_action?: string;
          p_content_id: string;
          p_content_type: string;
          p_score: number;
          p_user_id: string;
          p_warnings: string[];
        };
        Returns: undefined;
      };
      log_security_event: {
        Args: {
          p_action: string;
          p_new_values?: Json;
          p_old_values?: Json;
          p_resource_id?: string;
          p_resource_type: string;
        };
        Returns: undefined;
      };
      submit_ad_for_approval: {
        Args: { p_ad_id: string };
        Returns: string;
      };
      track_activity: {
        Args: {
          p_city?: string;
          p_country?: string;
          p_event_type: string;
          p_ip_address?: unknown;
          p_metadata?: Json;
          p_resource_id?: string;
          p_resource_type?: string;
          p_session_id: string;
          p_user_agent?: string;
          p_user_id: string;
        };
        Returns: string;
      };
      update_currency_rates: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
    };
    Enums: {
      ad_status: 'draft' | 'pending_approval' | 'approved' | 'rejected' | 'paused' | 'expired';
      campaign_objective: 'awareness' | 'traffic' | 'conversions' | 'leads';
      payment_status: 'pending' | 'completed' | 'failed' | 'refunded';
      plan_tier: 'free' | 'basic' | 'premium' | 'enterprise';
      publication_status: 'pending' | 'publishing' | 'published' | 'failed' | 'paused' | 'expired';
      publishing_platform:
        | 'google_ads'
        | 'facebook_ads'
        | 'instagram_ads'
        | 'tiktok_ads'
        | 'youtube_ads';
      user_role: 'user' | 'admin' | 'sub_admin';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      ad_status: ['draft', 'pending_approval', 'approved', 'rejected', 'paused', 'expired'],
      payment_status: ['pending', 'completed', 'failed', 'refunded'],
      plan_tier: ['free', 'basic', 'premium', 'enterprise'],
      publication_status: ['pending', 'publishing', 'published', 'failed', 'paused', 'expired'],
      publishing_platform: [
        'google_ads',
        'facebook_ads',
        'instagram_ads',
        'tiktok_ads',
        'youtube_ads',
      ],
      user_role: ['user', 'admin', 'sub_admin'],
    },
  },
} as const;
