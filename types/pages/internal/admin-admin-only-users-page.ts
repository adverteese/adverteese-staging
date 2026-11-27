/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export type DeleteUserResponse = { error?: string };

export interface UserProfile {
  id: string;
  user_id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  role: 'user' | 'admin' | 'sub_admin';
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}
