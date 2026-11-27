// @ts-nocheck
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ChevronLeft, ChevronRight, Quote, Loader2 } from 'lucide-react';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Card } from './card';
import { Button } from './button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { supabase } from '@/integrations/supabase/client';

interface Testimonial {
  id: string;
  name: string;
  role: string;
  company: string;
  industry?: string;
  rating: number;
  content: string;
  results?: string;
  image_url?: string;
  video_url?: string;
  is_featured: boolean;
  is_active: boolean;
  created_at: string;
}

export function VercelTestimonialCarousel() {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [hoveredCard, setHoveredCard] = useState<number | null>(null);

  // No invented fallback: only real, approved testimonials are ever shown.
  const fallbackTestimonials = useMemo(() => [] as Testimonial[], []);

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
          })),
        );
      } else {
        // Use database data, or fallback if empty
        setTestimonials(
          data && data.length > 0
            ? data
            : fallbackTestimonials.map((t, index) => ({
                ...t,
                id: `fallback-${index}`,
                is_active: true,
                created_at: new Date().toISOString(),
              })),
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
        })),
      );
    } finally {
      setLoading(false);
    }
  }, [fallbackTestimonials]);

  useEffect(() => {
    fetchTestimonials();
  }, [fetchTestimonials]);

  useEffect(() => {
    if (!isAutoPlaying || testimonials.length === 0) return;

    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % testimonials.length);
    }, 4000);

    return () => clearInterval(interval);
  }, [isAutoPlaying, testimonials.length]);

  useEffect(() => {
    if (testimonials.length > 0) {
      setCurrentIndex(0);
    }
  }, [testimonials.length]);

  const goToPrevious = () => {
    setCurrentIndex((prev) => (prev - 1 + testimonials.length) % testimonials.length);
    setIsAutoPlaying(false);
  };

  const goToNext = () => {
    setCurrentIndex((prev) => (prev + 1) % testimonials.length);
    setIsAutoPlaying(false);
  };

  const goToSlide = (index: number) => {
    setCurrentIndex(index);
    setIsAutoPlaying(false);
  };

  const getCardPosition = (index: number) => {
    const diff = (index - currentIndex + testimonials.length) % testimonials.length;

    if (diff === 0) return 'center';
    if (diff === 1 || diff === testimonials.length - 1) return 'side';
    return 'hidden';
  };

  const getCardStyle = (index: number, position: string) => {
    const baseStyle = 'absolute top-1/2 left-1/2 transition-all duration-700 ease-out';

    switch (position) {
      case 'center':
        return `${baseStyle} transform -translate-x-1/2 -translate-y-1/2 z-20 scale-100 opacity-100`;
      case 'side':
        const isLeft =
          (index - currentIndex + testimonials.length) % testimonials.length ===
          testimonials.length - 1;
        return `${baseStyle} transform ${isLeft ? '-translate-x-[120%]' : 'translate-x-[20%]'} -translate-y-1/2 z-10 scale-75 opacity-60`;
      default:
        return `${baseStyle} transform -translate-x-1/2 -translate-y-1/2 z-0 scale-50 opacity-20 pointer-events-none`;
    }
  };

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

  if (testimonials.length === 0) return null;

  return (
    <section className="py-24 bg-gradient-to-br from-background via-muted/20 to-background overflow-hidden">
      <div className="container mx-auto px-4">
        <div className="text-center mb-16">
          <h2 className="text-5xl md:text-6xl font-bold font-space-grotesk mb-6 bg-gradient-primary bg-clip-text text-transparent">
            Success Stories
          </h2>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Discover how industry leaders are achieving extraordinary results with our platform
          </p>
        </div>

        {/* 3D Testimonial Carousel */}
        <div
          className="relative h-[500px] max-w-4xl mx-auto mb-12"
          style={{ perspective: '1000px' }}
        >
          {testimonials.map((testimonial, index) => {
            const position = getCardPosition(index);
            const isHovered = hoveredCard === index;

            return (
              <Card
                key={testimonial.id}
                className={`${getCardStyle(index, position)} w-[400px] p-8 cursor-pointer
                  bg-card/80 backdrop-blur-lg border border-border/50
                  hover:border-primary/30 transition-all duration-500
                  ${position === 'center' ? 'shadow-hero' : 'shadow-card'}
                  ${isHovered && position === 'center' ? 'scale-105' : ''}
                  dark:bg-card/90 dark:shadow-glass
                  ${position === 'center' ? 'dark:border-primary/20' : ''}
                `}
                style={{
                  transform:
                    position === 'center' && isHovered
                      ? `translate(-50%, -50%) rotateY(${Math.sin(Date.now() * 0.001) * 3}deg) scale(1.05)`
                      : undefined,
                }}
                onMouseEnter={() => setHoveredCard(index)}
                onMouseLeave={() => setHoveredCard(null)}
                onClick={() => position !== 'center' && goToSlide(index)}
              >
                {/* Glassmorphism overlay for dark mode */}
                <div className="absolute inset-0 rounded-lg bg-gradient-glass opacity-0 dark:opacity-100 pointer-events-none" />

                <div className="relative z-10">
                  {/* Quote Icon */}
                  <div className="mb-6">
                    <Quote className="h-8 w-8 text-primary/60" />
                  </div>

                  {/* Rating Stars */}
                  <div className="flex mb-4">
                    {[...Array(testimonial.rating)].map((_, i) => (
                      <svg
                        key={i}
                        className="w-5 h-5 text-yellow-400 fill-current"
                        viewBox="0 0 20 20"
                      >
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                    ))}
                  </div>

                  {/* Testimonial Content */}
                  <blockquote className="text-lg leading-relaxed mb-6 font-serif italic text-foreground/90">
                    "{testimonial.content}"
                  </blockquote>

                  {/* Results Badge */}
                  <div className="mb-6">
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-gradient-accent text-accent-foreground">
                      {testimonial.results}
                    </span>
                  </div>

                  {/* Author Info */}
                  <div className="flex items-center">
                    <Avatar className="h-12 w-12 mr-4 ring-2 ring-primary/20">
                      <AvatarImage src={testimonial.image_url} alt={testimonial.name} />
                      <AvatarFallback className="bg-gradient-primary text-primary-foreground font-semibold">
                        {testimonial.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')}
                      </AvatarFallback>
                    </Avatar>

                    <div>
                      <div className="font-semibold text-foreground">{testimonial.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {testimonial.role} at {testimonial.company}
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        {/* Navigation Controls */}
        <div className="flex items-center justify-center space-x-4">
          <Button
            variant="outline"
            size="icon"
            onClick={goToPrevious}
            className="rounded-full border-border/50 hover:border-primary/50 hover:bg-primary/10 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          {/* Dot Indicators */}
          <div className="flex space-x-2">
            {testimonials.map((_, index) => (
              <button
                key={index}
                onClick={() => goToSlide(index)}
                className={`w-2 h-2 rounded-full transition-all duration-300 ${
                  index === currentIndex ? 'bg-primary w-8' : 'bg-border hover:bg-primary/50'
                }`}
              />
            ))}
          </div>

          <Button
            variant="outline"
            size="icon"
            onClick={goToNext}
            className="rounded-full border-border/50 hover:border-primary/50 hover:bg-primary/10 transition-colors"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        {/* Auto-play Toggle */}
        <div className="text-center mt-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsAutoPlaying(!isAutoPlaying)}
            className="text-muted-foreground hover:text-foreground"
          >
            {isAutoPlaying ? 'Pause' : 'Play'} Auto-rotation
          </Button>
        </div>
      </div>
    </section>
  );
}
