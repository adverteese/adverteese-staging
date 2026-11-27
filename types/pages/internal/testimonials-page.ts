/* eslint-disable @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any */


export interface Testimonial {
  id: string;
  name: string;
  role: string;
  company: string;
  industry: string | null;
  rating: number;
  content: string;
  results: string | null;
  image_url: string | null;
  video_url: string | null;
  is_featured: boolean;
  is_active: boolean;
  created_at: string;
}
