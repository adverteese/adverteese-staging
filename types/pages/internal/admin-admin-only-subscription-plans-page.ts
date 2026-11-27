/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */

type Database = any;
type Enums = any;

export type PlanFormData = {
  name: string;
  description?: string;
  tier: 'free' | 'basic' | 'premium' | 'enterprise';
  price: number;
  price_yearly: number;
  price_gbp: number | null;
  price_yearly_gbp: number | null;
  supports_yearly: boolean;
  currency: string;
  ad_limit: number;
  max_platforms: number;
  ai_generation_credits: number;
  ai_generation_credits_yearly: number;
  ai_credit_cycle: 'monthly' | 'yearly';
  ai_generation_enabled: boolean;
  advanced_features_enabled: boolean;
  is_active: boolean;
  allowed_platforms: Database['public']['Enums']['publishing_platform'][];
  features: string[];
};

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string | null;
  tier: Database['public']['Enums']['plan_tier'];
  price: number;
  price_yearly: number | null;
  price_gbp?: number | null;
  price_yearly_gbp?: number | null;
  supports_yearly: boolean;
  currency: string;
  ad_limit: number;
  max_platforms: number | null;
  max_duration_days: number | null;
  ai_generation_credits: number;
  ai_generation_credits_yearly: number | null;
  ai_credit_cycle: 'monthly' | 'yearly';
  ai_generation_enabled: boolean;
  advanced_features_enabled: boolean;
  is_active: boolean;
  allowed_platforms: Database['public']['Enums']['publishing_platform'][] | null;
  features: string[] | null;
  created_at: string;
  updated_at: string;
}
