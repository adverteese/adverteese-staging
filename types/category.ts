export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  parent_id?: string | null;
  is_active?: boolean;
  category_type?: 'ad' | 'blog';
  created_at?: string;
  children?: Category[];
  parent?: {
    name: string;
  };
}
