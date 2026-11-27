import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Linkedin, Mail, ExternalLink, Calendar, FileText } from 'lucide-react';
import { XLogo } from '@/components/ui/X';

interface Author {
  first_name: string;
  last_name: string;
  avatar_url?: string;
  bio?: string;
  linkedin_url?: string;
  twitter_url?: string;
  email?: string;
  website_url?: string;
  join_date?: string;
  posts_count?: number;
}

interface AuthorBioCardProps {
  author: Author;
}

const AuthorBioCard: React.FC<AuthorBioCardProps> = ({ author }) => {
  const authorName = `${author.first_name} ${author.last_name}`;
  const initials = `${author.first_name[0]}${author.last_name[0]}`;

  // Use provided author details or fall back to default values
  const bio =
    author.bio ||
    'Passionate writer and digital marketing expert with over 5 years of experience creating compelling content that drives engagement and conversions. Specializes in advertising strategies and content marketing.';
  const postsCount = author.posts_count ?? 24;
  const joinDate = author.join_date || '2022-01-15';

  return (
    <Card className="bg-gradient-to-br from-background via-muted/10 to-background border-border/50 shadow-lg overflow-hidden">
      <CardContent className="p-6">
        <div className="flex flex-col sm:flex-row items-start gap-6">
          {/* Avatar */}
          <div className="flex-shrink-0">
            <Avatar className="h-20 w-20 ring-4 ring-primary/10 shadow-lg">
              <AvatarImage src={author.avatar_url} alt={authorName} />
              <AvatarFallback className="text-xl bg-gradient-to-br from-primary to-primary/80 text-primary-foreground font-poppins font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
          </div>

          {/* Content */}
          <div className="flex-1 space-y-4">
            {/* Header */}
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <h3 className="text-xl font-bold font-poppins bg-gradient-to-r from-foreground to-foreground/80 bg-clip-text text-transparent">
                  {authorName}
                </h3>
                <Badge variant="secondary" className="font-inter text-xs w-fit">
                  Author
                </Badge>
              </div>

              {/* Stats */}
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <div className="flex items-center gap-1">
                  <FileText className="h-3 w-3" />
                  <span className="font-inter">{postsCount} articles</span>
                </div>
                <div className="flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  <span className="font-inter">
                    Joined{' '}
                    {new Date(joinDate).toLocaleDateString('en-US', {
                      year: 'numeric',
                      month: 'long',
                    })}
                  </span>
                </div>
              </div>
            </div>

            {/* Bio */}
            <p className="text-muted-foreground font-inter leading-relaxed text-sm">{bio}</p>

            {/* Social Links */}
            <div className="flex flex-wrap items-center gap-2">
              {author.twitter_url && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(author.twitter_url, '_blank')}
                  className="hover:bg-muted transition-colors"
                >
                  <XLogo className="h-3 w-3 mr-1" />
                  <span className="font-inter text-xs">X</span>
                </Button>
              )}

              {author.linkedin_url && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(author.linkedin_url, '_blank')}
                  className="hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 transition-colors"
                >
                  <Linkedin className="h-3 w-3 mr-1" />
                  <span className="font-inter text-xs">LinkedIn</span>
                </Button>
              )}

              {author.website_url && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(author.website_url, '_blank')}
                  className="hover:bg-muted transition-colors"
                >
                  <ExternalLink className="h-3 w-3 mr-1" />
                  <span className="font-inter text-xs">Website</span>
                </Button>
              )}

              {author.email && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(`mailto:${author.email}`, '_blank')}
                  className="hover:bg-muted transition-colors"
                >
                  <Mail className="h-3 w-3 mr-1" />
                  <span className="font-inter text-xs">Email</span>
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Quote or highlight */}
        <div className="mt-6 pt-6 border-t border-border/50">
          <blockquote className="italic text-muted-foreground font-inter text-sm border-l-4 border-primary/20 pl-4">
            "Creating content that not only informs but inspires action is what drives my passion
            for writing."
          </blockquote>
        </div>
      </CardContent>
    </Card>
  );
};

export default AuthorBioCard;
