/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export type CategoryFormSubmit = {
  name: string;
  slug: string;
  description?: string | null;
  parent_id?: string | null;
  is_active?: boolean;
};

export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: 'info' | 'warning' | 'success' | 'error';
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  target_audience: string;
  created_at: string;
}

export type AnnouncementsListResponse = { announcements: Announcement[] };
