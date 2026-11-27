/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface UserSubscription {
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
    price: number;
    tier: string;
  };
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  tier: string;
  is_active: boolean;
}

export interface User {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
}
