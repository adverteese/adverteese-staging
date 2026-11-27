'use client';

import { useState, useEffect, useCallback } from 'react';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Star, Quote, Filter, Play, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { AppTestimonialsPageTestimonial as Testimonial } from '@/types/pages/content-pages';


// No invented fallback: only real, approved testimonials are ever shown.
const fallbackTestimonials: Testimonial[] = [];

const Testimonials = () => {
  const [selectedFilter, setSelectedFilter] = useState('all');
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [loading, setLoading] = useState(true);

  const industries = [
    'all',
    'Technology',
    'Restaurant',
    'E-commerce',
    'Healthcare',
    'Fashion',
    'Construction',
  ];

  const fetchTestimonials = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('testimonials')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Error fetching testimonials:', error);
        // Use fallback data if database fails
        setTestimonials(
          fallbackTestimonials.map((t, index) => ({
            ...t,
            id: `fallback-${index}`,
            is_active: true,
            created_at: new Date().toISOString(),
          })) as Testimonial[],
        );
      } else {
        // Use database data, or fallback if empty
        setTestimonials(
          data && data.length > 0
            ? (data as Testimonial[])
            : (fallbackTestimonials.map((t, index) => ({
                ...t,
                id: `fallback-${index}`,
                is_active: true,
                created_at: new Date().toISOString(),
              })) as Testimonial[]),
        );
      }
    } catch (error) {
      console.error('Error:', error);
      // Use fallback data on any error
      setTestimonials(
        fallbackTestimonials.map((t, index) => ({
          ...t,
          id: `fallback-${index}`,
          is_active: true,
          created_at: new Date().toISOString(),
        })) as Testimonial[],
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTestimonials();
  }, [fetchTestimonials]);

  const filteredTestimonials =
    selectedFilter === 'all'
      ? testimonials
      : testimonials.filter((t) => t.industry === selectedFilter);

  const featuredTestimonials = testimonials.filter((t) => t.is_featured);

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <Navigation />
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin" />
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="dark:text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Quote className="h-16 w-16 mx-auto mb-4 opacity-90" />
          <h1 className="text-4xl md:text-5xl mb-4 lg:text-6xl font-bold font-poppins">
            Customer Success Stories
          </h1>
          <p className="text-xl mb-8 opacity-90">See how businesses are thriving with Adverteese</p>

        </div>
      </section>

      {testimonials.length === 0 && (
        <section className="py-16">
          <div className="max-w-2xl mx-auto px-4 text-center">
            <h2 className="text-3xl font-bold mb-4">Customer stories coming soon</h2>
            <p className="text-lg text-muted-foreground mb-8">
              We are a new company and will share real stories here, with our customers&apos; permission.
            </p>
            <a href="/contact">
              <Button size="lg">Get in touch</Button>
            </a>
          </div>
        </section>
      )}

      {testimonials.length > 0 && (
        <>
      {/* Featured Testimonials Carousel */}
      <section className="py-12 bg-muted/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-center mb-8">Featured Success Stories</h2>
          <div className="grid md:grid-cols-3 gap-6">
            {featuredTestimonials.map((testimonial) => (
              <Card key={testimonial.id} className="shadow-card hover-scale">
                <CardContent className="p-6">
                  <div className="flex items-center mb-4">
                    <Avatar className="h-12 w-12 mr-4">
                      <AvatarImage
                        src={testimonial.image_url || undefined}
                        alt={testimonial.name}
                      />
                      <AvatarFallback>
                        {testimonial.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <h3 className="font-semibold">{testimonial.name}</h3>
                      <p className="text-sm text-muted-foreground">{testimonial.role}</p>
                      <p className="text-sm text-muted-foreground">{testimonial.company}</p>
                    </div>
                  </div>

                  <div className="flex items-center mb-3">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                    ))}
                  </div>

                  <Quote className="h-8 w-8 text-primary opacity-50 mb-2" />
                  <p className="text-muted-foreground mb-4 line-clamp-4">{testimonial.content}</p>

                  <Badge variant="secondary" className="bg-success/10 text-success">
                    {testimonial.results}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* All Testimonials */}
      <section className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-3xl font-bold">All Testimonials</h2>

            {/* Filter */}
            <div className="flex items-center space-x-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select
                value={selectedFilter}
                onValueChange={(value) => setSelectedFilter(value)}
              >
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Industries" />
                </SelectTrigger>
                <SelectContent>
                  {industries.map((industry) => (
                    <SelectItem key={industry} value={industry}>
                      {industry === 'all' ? 'All Industries' : industry}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTestimonials.map((testimonial) => (
              <Card key={testimonial.id} className="shadow-card hover-scale">
                <CardContent className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center">
                      <Avatar className="h-10 w-10 mr-3">
                        <AvatarImage
                          src={testimonial.image_url || undefined}
                          alt={testimonial.name}
                        />
                        <AvatarFallback>
                          {testimonial.name
                            .split(' ')
                            .map((n) => n[0])
                            .join('')}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <h3 className="font-medium text-sm">{testimonial.name}</h3>
                        <p className="text-xs text-muted-foreground">{testimonial.role}</p>
                        <p className="text-xs text-muted-foreground">{testimonial.company}</p>
                      </div>
                    </div>
                    {testimonial.video_url && (
                      <Button size="sm" variant="ghost" className="p-1">
                        <Play className="h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center">
                      {[...Array(5)].map((_, i) => (
                        <Star key={i} className="h-3 w-3 fill-yellow-400 text-yellow-400" />
                      ))}
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {testimonial.industry}
                    </Badge>
                  </div>

                  <p className="text-sm text-muted-foreground mb-4 line-clamp-3">
                    {testimonial.content}
                  </p>

                  <Badge variant="secondary" className="bg-success/10 text-success text-xs">
                    {testimonial.results}
                  </Badge>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
        </>
      )}

      {/* CTA Section */}
      <section className="py-16 bg-gradient-hero text-primary-foreground">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">
            Ready to Join Our Success Stories?
          </h2>
          <p className="text-xl mb-8 opacity-90">
            Start creating ads that convert and grow your business with Adverteese today.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <a href="/auth">
              <Button
                size="lg"
                variant="secondary"
                className="bg-white text-primary hover:bg-white/90"
              >
                Start Free Trial
              </Button>
            </a>
            <a href="https://cal.com/adverteese/30min">
              <Button
                size="lg"
                variant="outline"
                className="border-white text-primary hover:bg-white hover:text-primary"
              >
                Schedule Consultation
              </Button>
            </a>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Testimonials;
