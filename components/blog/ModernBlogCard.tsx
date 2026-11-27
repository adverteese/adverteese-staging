import Image from 'next/image';
import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useNavigate } from '@/lib/navigation';
import { format } from 'date-fns';
import TextToSpeech from '@/components/blog/TextToSpeech';
import { Calendar, Clock, Eye, Star, User, ArrowRight } from 'lucide-react';

interface BlogPost {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  is_featured: boolean;
  views_count: number;
  created_at: string;
  published_at: string;
  featured_image_url?: string;
  author_id: string;
  author?: {
    first_name: string;
    last_name: string;
    avatar_url?: string;
  };
}

interface ModernBlogCardProps {
  post: BlogPost;
}

const ModernBlogCard: React.FC<ModernBlogCardProps> = ({ post }) => {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate(`/blog/${post.slug}`);
  };

  const readingTime = Math.ceil(post.content.length / 1000);

  return (
    <Card
      className="group cursor-pointer overflow-hidden border-border/50 bg-gradient-to-br from-background to-background/80 hover:shadow-card-hover transition-all duration-300 hover:scale-[1.02] hover:border-primary/20"
      onClick={handleClick}
    >
      {/* Featured Image */}
      {post.featured_image_url && (
        <div className="relative aspect-[16/9] overflow-hidden">
          <Image unoptimized width={1200} height={800}
            src={post.featured_image_url}
            alt={post.title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

          {/* Featured Badge */}
          {post.is_featured && (
            <Badge className="absolute top-4 left-4 bg-gradient-to-r from-yellow-500 to-yellow-600 text-white border-none shadow-lg">
              <Star className="h-3 w-3 mr-1 fill-current" />
              Featured
            </Badge>
          )}

          {/* Category Badge */}
          {post.category && (
            <Badge
              variant="secondary"
              className="absolute top-4 right-4 bg-background/90 backdrop-blur-sm text-foreground hover:bg-background transition-colors"
            >
              {post.category}
            </Badge>
          )}
        </div>
      )}

      <CardContent className="p-6 space-y-4">
        {/* Title & Excerpt */}
        <div className="space-y-3">
          <h2 className="text-xl font-bold font-poppins leading-tight line-clamp-2 group-hover:text-primary transition-colors duration-200">
            {post.title}
          </h2>

          {post.excerpt && (
            <p className="text-muted-foreground font-inter leading-relaxed line-clamp-3 text-base">
              {post.excerpt}
            </p>
          )}
        </div>

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {post.tags.slice(0, 3).map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="text-xs font-inter hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  // Handle tag click if needed
                }}
              >
                #{tag}
              </Badge>
            ))}
            {post.tags.length > 3 && (
              <Badge variant="outline" className="text-xs font-inter">
                +{post.tags.length - 3} more
              </Badge>
            )}
          </div>
        )}

        {/* Metadata */}
        <div className="flex items-center justify-between pt-4 border-t border-border/50">
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              <span className="font-inter">
                {format(new Date(post.published_at || post.created_at), 'MMM d, yyyy')}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              <span className="font-inter">{readingTime} min read</span>
            </div>

            <div className="flex items-center gap-1">
              <Eye className="h-3 w-3" />
              <span className="font-inter">{post.views_count}</span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <div onClick={(e) => e.stopPropagation()}>
              <TextToSpeech
                text={`${post.title}. ${post.excerpt || post.content.slice(0, 200)}`}
                className="opacity-0 group-hover:opacity-100 transition-opacity duration-200"
              />
            </div>

            <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all duration-200" />
          </div>
        </div>

        {/* Author Preview */}
        <div className="flex items-center gap-3 pt-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <Avatar className="h-6 w-6">
            <AvatarImage src={post.author?.avatar_url} />
            <AvatarFallback className="text-xs bg-gradient-to-br from-primary to-primary/80 text-primary-foreground">
              {post.author ? (
                `${post.author.first_name[0]}${post.author.last_name[0]}`
              ) : (
                <User className="h-3 w-3" />
              )}
            </AvatarFallback>
          </Avatar>
          <span className="text-xs text-muted-foreground font-inter">
            By{' '}
            {post.author ? `${post.author.first_name} ${post.author.last_name}` : 'Adverteese Team'}{' '}
            • {format(new Date(post.published_at || post.created_at), 'MMM d')}
          </span>
        </div>
      </CardContent>
    </Card>
  );
};

export default ModernBlogCard;


