'use client';

import Image from 'next/image';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Button } from '@/components/ui/button';
import { Iphone } from "@/components/magicui/iphone"
import { TextReveal } from '@/components/magicui/text-reveal';
import { AnimatedBeamMultipleOutputDemo } from '@/components/magicui/beam';
import { Meteors } from '@/components/magicui/meteors';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { Link } from '@/lib/navigation';
import MacbookScrollDemo from '@/components/ui/macbook-scroll-demo';
import { useCallback, useEffect, useState, lazy, Suspense } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Zap, Target, BarChart3, Sparkles, Rocket, ArrowRight, Play, ChevronRight } from 'lucide-react';

import type { AppHomePageClientHomeTestimonial as HomeTestimonial } from '@/types/pages/home';

const VercelTestimonialCarousel = lazy(() =>
  import('@/components/ui/vercel-testimonial-carousel').then((m) => ({
    default: m.VercelTestimonialCarousel,
  })),
);

const MatrixAnalyticsPreview = () => {
  return (
    <section className="py-10 bg-slate-50/70 dark:bg-slate-950/30">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="mb-10 space-y-3">
          <h3 className="text-4xl md:text-5xl font-bold font-space-grotesk text-slate-900 dark:text-white">
            Advanced matrix analytics dashboard
          </h3>
        </div>

        <div className="space-y-8">
          <div className="rounded-[32px] border border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/40 shadow-[0_24px_80px_-40px_rgba(15,23,42,0.45)] overflow-hidden">
            <MacbookScrollDemo
              showGradient
              style={{ minHeight: '80vh' }}
              className="min-h-[80vh] sm:scale-50 md:scale-75 lg:scale-90 py-10 md:py-20"
            />
          </div>

        </div>
      </div>
    </section>
  );
};

export default function Index() {
  const { user } = useAuth();
  // Only real, approved testimonials are ever shown. Until there are some, none appear.
  const [homeTestimonials, setHomeTestimonials] = useState<HomeTestimonial[]>([]);

  const [loadCarousel, setLoadCarousel] = useState(false);
  useEffect(() => {
    const onInteract = () => setLoadCarousel(true);
    window.addEventListener('scroll', onInteract, { once: true });
    window.addEventListener('mousemove', onInteract, { once: true });
    window.addEventListener('touchstart', onInteract, { once: true });
    window.addEventListener('keydown', onInteract, { once: true });

    return () => {
      window.removeEventListener('scroll', onInteract);
      window.removeEventListener('mousemove', onInteract);
      window.removeEventListener('touchstart', onInteract);
      window.removeEventListener('keydown', onInteract);
    };
  }, []);

  const fetchHomeTestimonials = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('testimonials')
        .select('id,name,role,company,image_url,results,is_active,created_at')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        setHomeTestimonials(data as HomeTestimonial[]);
      }
    } catch {
      // Silently keep fallback on any error
    }
  }, []);

  useEffect(() => {
    fetchHomeTestimonials();
  }, [fetchHomeTestimonials]);

  function TextRevealDemo() {
    return (
      <TextReveal vhPerWord={5} minVh={240} tailWords={2}>
        Turn clicks into customers across the globe
      </TextReveal>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      <main>
        {/* Hero Section - Vercel-inspired */}
        <section className="relative pt-20 pb-32">
          {/* Animated Background */}
          <div
            className="absolute inset-0 bg-gradient-hero opacity-10 animate-gradient-shift"
            style={{ backgroundSize: '200% 200%' }}
          />

          {/* Floating Elements */}
          <div className="absolute top-20 left-10 w-20 h-20 bg-primary/10 rounded-full blur-xl animate-float" />
          <div
            className="absolute top-40 right-20 w-32 h-32 bg-accent/10 rounded-full blur-xl animate-float"
            style={{ animationDelay: '2s' }}
          />
          <div className="absolute bottom-20 left-1/4 w-16 h-16 bg-primary/5 rounded-full blur-lg animate-tilt" />

          <div className="container mx-auto px-4 relative z-10">
            <div className="max-w-5xl mx-auto text-center">
              <div className="relative flex h-[500px] w-full flex-col items-center justify-center overflow-hidden rounded-lg">
                <Meteors number={30} />
                {/* Main Headline */}
                <h1 className="font-bold font-space-grotesk mb-8 leading-none">
                  <span
                    className="text-6xl md:text-8xl lg:text-9xl bg-gradient-primary bg-clip-text text-transparent animate-gradient-shift"
                    style={{ backgroundSize: '200% 200%' }}
                  >
                    Adverteese
                  </span>
                  <br />
                  <span className="text-4xl md:text-5xl lg:text-6xl text-foreground/90">
                    Smart Advertising Platform for Small Businesses
                  </span>
                </h1>

                {/* Subtitle */}
                <p className="text-xl md:text-2xl text-muted-foreground mb-12 max-w-3xl mx-auto leading-relaxed">
                  Plan, run, and continuously improve your ads using real performance data, all in one simple system.
                </p>

                {/* CTA Buttons */}
                <div className="flex flex-col sm:flex-row gap-4 justify-center mb-16">
                  <Link to={user ? '/dashboard' : '/auth'}>
                    <Button
                      size="lg"
                      className="group relative overflow-hidden px-8 py-4 text-lg font-semibold bg-gradient-primary hover:shadow-hero transition-all duration-300 hover:scale-105"
                    >
                      <span className="relative z-10 flex items-center">
                        {user ? 'Go to Dashboard' : 'Start Creating'}
                        <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </Button>
                  </Link>

                  <Button
                    variant="outline"
                    size="lg"
                    className="group px-8 py-4 text-lg font-semibold border-2 hover:border-primary/50 hover:bg-primary/5 transition-all duration-300"
                  >
                    <Play className="mr-2 h-5 w-5" />
                    Watch Demo
                  </Button>
                </div>
              </div>
              {/* IPhone */}
              <div className="flex">
                <TextRevealDemo />
                <div
                  className="pointer-events-none md:pointer-events-auto absolute right-3 -bottom-20 z-10 flex h-full w-full max-w-[300px] items-center justify-center transition-all duration-700 md:hover:scale-105 md:-bottom-28"
                  aria-hidden="true"
                  data-testid="hero-earth-wrapper"
                >               
                  <div className="w-[434px] h-48 scale-50 md:scale-75 lg:scale-90 z-auto">
                    <Iphone videoSrc="/adverteese.mp4" />
                  </div>
                </div>
              </div>

              {/* Three Modern Cards Section */}
              <div className="relative left-[48%] right-[48%] -ml-[46vw] -mr-[46vw] w-screen overflow-x-hidden max-w-[96vw] mx-auto text-center">
                <section className="py-20 bg-slate-50/80 dark:bg-slate-900/30">
                  <div className="container mx-auto px-4 md:px-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
                      {/* Card 1: Digital Marketing with 3D Icon */}
                      <article className="bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800/50 rounded-3xl shadow-xl shadow-slate-200/20 dark:shadow-slate-900/20 p-8 relative overflow-hidden hover:-translate-y-1 hover:shadow-2xl hover:shadow-slate-200/30 dark:hover:shadow-slate-900/30 transition-all duration-500 group">
                        {/* Subtle gradient background */}
                        <div className="absolute inset-0 bg-gradient-to-br from-orange-50/40 to-rose-50/40 dark:from-orange-950/10 dark:to-rose-950/10"></div>

                        <div className="relative z-10">
                          {/* 3D Marketing Icon */}
                          <div className="w-16 h-16 mb-8 relative">
                            <div className="absolute inset-0 bg-gradient-to-br from-orange-400 via-rose-500 to-pink-500 rounded-2xl shadow-lg shadow-rose-200/50 dark:shadow-rose-900/30 transform rotate-3 group-hover:rotate-6 transition-transform duration-500"></div>
                            <div className="absolute inset-0.5 bg-gradient-to-br from-orange-300 to-rose-400 rounded-2xl flex items-center justify-center">
                              <Target className="w-8 h-8 text-white drop-shadow-sm" />
                            </div>
                          </div>

                          <h3 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mb-4 leading-tight">
                            Advertising That Improves Over Time

                          </h3>

                          <p className="text-slate-600 dark:text-slate-400 mb-8 leading-relaxed text-base">
                            Adverteese uses live performance data to refine targeting, creatives, and delivery, so every campaign gets smarter with use.
                          </p>

                          <Button
                            asChild
                            className="inline-flex items-center rounded-2xl bg-slate-900 text-white px-6 py-3 hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 transition-all duration-300 text-sm font-semibold shadow-lg hover:shadow-xl hover:scale-105"
                          >
                            <a href="/faq">
                              Learn More
                              <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                            </a>
                          </Button>
                        </div>
                      </article>

                      {/* Card 2: Growth Performance - Enhanced Layout */}
                      <article className="bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800/50 rounded-3xl shadow-xl shadow-slate-200/20 dark:shadow-slate-900/20 p-8 relative overflow-hidden hover:-translate-y-1 hover:shadow-2xl hover:shadow-slate-200/30 dark:hover:shadow-slate-900/30 transition-all duration-500">
                        {/* Image panel with floating chips (like your example) */}
                        <div className="relative mx-auto mb-6 w-80 sm:w-56 md:w-64 lg:w-72 aspect-[4/5]">
                          <div
                            className="absolute inset-0 rounded-2xl overflow-hidden shadow-2xl ring-1
                                        ring-slate-200/60 dark:ring-slate-700/60 z-0"
                          >
                            <Image unoptimized
                              src="/hero.webp"
                              alt="adverteese"
                              width={1280}
                              height={1280}
                              fetchPriority="high"
                              loading="eager"
                              className="h-full w-full object-cover [object-position:50%_50%] bg-slate-100 dark:bg-slate-800"
                            />
                          </div>

                          {/* Top-left growth chip */}
                          <div className="absolute -top-3 -left-4 z-10 inline-flex items-center gap-2 rounded-2xl bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-4 py-2 text-sm font-semibold shadow-xl border border-slate-200 dark:border-slate-700">
                            <span className="text-lg">🌍</span>
                            Let's Adverteese!
                          </div>

                          {/* Top-right segmentation card */}
                          <div className="absolute -top-4 -right-8 lg:-right-6 z-10 bg-white/90 dark:bg-slate-800/90 backdrop-blur rounded-2xl p-4 shadow-xl border border-slate-200 dark:border-slate-700">
                            <div className="text-xs text-slate-500 dark:text-slate-400 mb-2 font-medium">
                              Segmentation
                            </div>
                            <div className="flex items-end gap-1 h-6">
                              <div className="w-2 bg-gradient-to-t from-pink-400 to-rose-300 rounded-full h-3" />
                              <div className="w-2 bg-gradient-to-t from-pink-500 to-rose-400 rounded-full h-5" />
                              <div className="w-2 bg-gradient-to-t from-pink-600 to-rose-500 rounded-full h-6" />
                              <div className="w-2 bg-gradient-to-t from-pink-400 to-rose-300 rounded-full h-4" />
                            </div>
                          </div>

                          {/* Left-center Google Ads badge */}
                          <div className="absolute top-1/2 -left-8 lg:-left-8 -translate-y-1/2 z-10 bg-white dark:bg-slate-800 rounded-2xl p-4 shadow-xl border border-slate-200 dark:border-slate-700 min-w-max">
                            <div className="flex items-center gap-3 mb-2">
                              <div className="w-6 h-6 bg-gradient-to-r from-blue-500 via-green-500 to-yellow-500 rounded-lg flex items-center justify-center text-white text-sm font-bold shadow-sm">
                                G
                              </div>
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                                Google Ads
                              </span>
                            </div>
                          </div>

                        </div>
                      </article>

                      {/* Card 3: Satisfied Customers */}
                      <article className="bg-white dark:bg-slate-900 border border-slate-200/50 dark:border-slate-800/50 rounded-3xl shadow-xl shadow-slate-200/20 dark:shadow-slate-900/20 p-8 relative overflow-hidden hover:-translate-y-1 hover:shadow-2xl hover:shadow-slate-200/30 dark:hover:shadow-slate-900/30 transition-all duration-500">
                        <div className="relative z-10">
                          {/* Satisfied customers badge */}
                          <div className="inline-flex items-center gap-2 rounded-2xl bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300 px-4 py-2 text-sm font-semibold mb-6 shadow-sm">
                            <div className="w-3 h-3 bg-green-500 rounded-full animate-pulse"></div>
                            Built for small businesses
                          </div>

                          {/* Customer avatars */}
                          {homeTestimonials.length > 0 && (
                          <TooltipProvider>
                            <div className="flex justify-center mb-6 -space-x-2">
                              {homeTestimonials.slice(0, 4).map((t) => (
                                <Tooltip key={t.id}>
                                  <TooltipTrigger asChild>
                                    <Image unoptimized width={1200} height={800}
                                      src={t.image_url || t.image || '/placeholder.svg'}
                                      alt={t.name}
                                      className="w-10 h-10 rounded-full border-2 border-white dark:border-slate-900 object-cover shadow-lg"
                                    />
                                  </TooltipTrigger>
                                  <TooltipContent className="text-center">
                                    <p className="font-semibold">{t.name}</p>
                                    <p className="text-sm text-muted-foreground">{t.role}</p>
                                    {t.results && (
                                      <p className="text-xs text-primary font-medium">
                                        {t.results}
                                      </p>
                                    )}
                                  </TooltipContent>
                                </Tooltip>
                              ))}
                            </div>
                          </TooltipProvider>
                          )}

                          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-4 text-center">
                            Made for small businesses
                          </h3>

                          {/* Call to action */}
                          <div className="text-center">
                            <p className="text-slate-600 dark:text-slate-400 text-sm mb-4 leading-relaxed">
                              Join businesses using Adverteese to simplify advertising and make better campaign decisions.
                            </p>

                            <Button className="inline-flex items-center rounded-2xl bg-gradient-to-r from-blue-500 to-purple-600 text-white px-6 py-3 hover:from-blue-600 hover:to-purple-700 transition-all duration-300 text-sm font-semibold shadow-lg hover:shadow-xl hover:scale-105">
                              Get Started
                              <ChevronRight className="ml-2 w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      </article>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>

        <MatrixAnalyticsPreview />

        {/* Features Section - Services Grid */}
        <section className="py-24 bg-gradient-to-b from-muted/20 to-background">
          <div className="container mx-auto px-4">
            <div className="text-center mb-16">
              <h2 className="text-4xl md:text-5xl font-bold font-space-grotesk mb-6">
                Everything you need to
                <span className="bg-gradient-accent bg-clip-text text-transparent"> excel</span>
              </h2>
              <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
                Powerful features designed to transform your advertising workflow
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
              <AnimatedBeamMultipleOutputDemo className="group relative overflow-hidden p-8 bg-card/80 backdrop-blur-sm border-border/50 hover:border-primary/30 hover:shadow-card-hover transition-all duration-500 hover:scale-105" />
              {[
                {
                  icon: Sparkles,
                  title: 'Closed-Loop AI Advertising',
                  href: '/doc',
                  description:
                    'Adverteese orchestrates generate -> deploy -> measure -> learn -> regenerate loops that continually sharpen every campaign.',
                  gradient: 'from-primary to-accent',
                },
                {
                  icon: Target,
                  title: 'Precision Targeting',
                  href: '/doc',
                  description:
                    'Reach the right audience with intelligent targeting algorithms and real-time optimisation.',
                  gradient: 'from-accent to-info',
                },
                {
                  icon: BarChart3,
                  title: 'Advanced Analytics',
                  href: '/doc',
                  description:
                    'Clear results from your own ads, so you can see what is working for your business.',
                  gradient: 'from-info to-success',
                },
                {
                  icon: Zap,
                  title: 'Lightning Fast',
                  href: '/doc',
                  description:
                    'Plan and create ads in minutes, not hours. Automated workflows help you get to market faster.',
                  gradient: 'from-success to-warning',
                },
                {
                  icon: Rocket,
                  title: 'Scale Effortlessly',
                  href: '/pricing',
                  description:
                    'Built for growth. Scale from startup to enterprise without missing a beat.',
                  gradient: 'from-destructive to-primary',
                },
              ].map((feature, index) => (
                <Card
                  key={index}
                  className="group relative overflow-hidden p-8 bg-card/80 backdrop-blur-sm border-border/50 hover:border-primary/30 hover:shadow-card-hover transition-all duration-500 hover:scale-105"
                >
                  {/* Gradient overlay on hover */}
                  <div
                    className={`absolute inset-0 bg-gradient-to-br ${feature.gradient} opacity-0 group-hover:opacity-5 transition-opacity duration-500`}
                  />

                  <div className="relative z-10">
                    {/* Icon with gradient border */}
                    <div
                      className={`inline-flex p-3 rounded-xl bg-gradient-to-br ${feature.gradient} mb-6 group-hover:scale-110 transition-transform duration-300`}
                    >
                      <feature.icon className="h-6 w-6 text-white" />
                    </div>

                    <h3 className="text-xl font-semibold mb-4 group-hover:text-primary transition-colors">
                      {feature.title}
                    </h3>

                    <p className="text-muted-foreground leading-relaxed">{feature.description}</p>

                    {/* Hover arrow */}
                    <Link
                      to={feature.href}
                      className="mt-4 flex items-center text-primary opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-all duration-300 transform translate-x-0 group-hover:translate-x-2"
                    >
                      <span className="text-sm font-medium mr-1">Learn more</span>
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          </div>
        </section>

        {/* Revolutionary 3D Testimonial Carousel */}
        {loadCarousel && (
          <Suspense fallback={<div className="h-96" />}>
            <VercelTestimonialCarousel />
          </Suspense>
        )}

        {/* Enhanced CTA Section */}
        <section className="py-16 bg-gradient-to-r from-background via-primary/5 to-background border-t border-border/50 backdrop-blur-lg">
          <div className="container mx-auto px-4">
            <div className="max-w-4xl mx-auto text-center">
              <h2 className="text-3xl md:text-4xl font-bold font-space-grotesk mb-6">
                Ready to transform your advertising?
              </h2>
              <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
                Be among the first businesses to use Adverteese
              </p>

              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link to={user ? '/dashboard' : '/auth'}>
                  <Button
                    size="lg"
                    className="group relative overflow-hidden px-8 py-4 text-lg font-semibold bg-gradient-primary hover:shadow-hero transition-all duration-300 hover:animate-magnetic"
                  >
                    <span className="relative z-10 flex items-center">
                      {user ? 'Go to Dashboard' : 'Start Free Trial'}
                      <ArrowRight className="ml-2 h-5 w-5 group-hover:translate-x-1 transition-transform" />
                    </span>
                  </Button>
                </Link>

                <a href="https://cal.com/adverteese/30min">
                  <Button
                    variant="outline"
                    size="lg"
                    className="px-8 py-4 text-lg font-semibold border-2 hover:border-primary/50 hover:bg-primary/5 transition-all duration-300"
                  >
                    Schedule a Consultation
                  </Button>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}



