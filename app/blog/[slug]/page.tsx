import type { Metadata } from 'next';
import { createClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import BlogDetailClient from './BlogDetailClient';

const DEFAULT_IMAGE = 'https://adverteese.com/SL3WyJXjve.jpg';
const SITE_URL = 'https://adverteese.com';

const resolveImageUrl = (imageUrl?: string | null) => {
  if (!imageUrl) return DEFAULT_IMAGE;
  if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    return imageUrl;
  }
  const normalizedPath = imageUrl.startsWith('/') ? imageUrl : `/${imageUrl}`;
  return `${SITE_URL}${normalizedPath}`;
};

const fetchBlogMetadata = async (slug: string) => {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return null;
  }

  const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
  const { data } = await supabase
    .from('blog_posts')
    .select('title, excerpt, featured_image_url, is_published')
    .eq('slug', slug)
    .eq('is_published', true)
    .maybeSingle();

  return data;
};

export async function generateMetadata({
  params,
}: {
  params: { slug: string } | Promise<{ slug: string }>;
}): Promise<Metadata> {
  const resolvedParams = await Promise.resolve(params);
  const post = await fetchBlogMetadata(resolvedParams.slug);

  if (!post) {
    return {
      title: 'Blog Details',
      description: 'Read blog details on Adverteese.',
      openGraph: {
        title: 'Blog Details',
        description: 'Read blog details on Adverteese.',
        images: [{ url: DEFAULT_IMAGE }],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Blog Details',
        description: 'Read blog details on Adverteese.',
        images: [DEFAULT_IMAGE],
      },
    };
  }

  const title = post.title || 'Blog Details';
  const description = post.excerpt || 'Read this Adverteese blog article.';
  const image = resolveImageUrl(post.featured_image_url);

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'article',
      images: [{ url: image }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default function BlogDetailPage() {
  return <BlogDetailClient />;
}
