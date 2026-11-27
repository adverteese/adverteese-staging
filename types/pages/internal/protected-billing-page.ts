/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  description: string;
  ad_limit: number;
  features: string[];
  tier: string;
  currency: string;
  price_yearly?: number | null;
  [key: string]: unknown;
}

export interface Subscription {
  id: string;
  plan_id: string;
  status: string;
  started_at: string;
  expires_at: string | null;
  billing_interval?: 'monthly' | 'yearly' | null;
  subscription_plans: SubscriptionPlan;
}

export interface Payment {
  id: string;
  amount: number;
  status: string;
  created_at: string;
  currency: string;
  metadata: PaymentMetadata | null;
}

export interface PaymentMetadata {
  plan_id?: string;
  payment_type?: string;
  billing_interval?: 'monthly' | 'yearly';
  featured_ad_id?: string;
  featured_days?: number;
  featured_ad_title?: string;
  [key: string]: unknown;
}

export interface FeaturedAdSummary {
  id: string;
  title: string | null;
}
