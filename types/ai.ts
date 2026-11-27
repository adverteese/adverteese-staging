export interface AdSummary {
  id: string;
  title: string;
  description?: string;
  views_count?: number;
  clicks_count?: number;
  created_at?: string;
  status?: string;
}

export interface UserProfile {
  user_id?: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  role?: 'admin' | 'sub_admin' | 'user' | string;
  two_factor_enabled?: boolean;
  created_at?: string;
  updated_at?: string;
}
