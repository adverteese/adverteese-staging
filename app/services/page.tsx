'use client';

import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  CheckCircle,
  Code,
  Palette,
  PenTool,
  FileText,
  Search,
  Megaphone,
  Smartphone,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from '@/lib/navigation';
import { ConsultationForm } from '@/components/services/ConsultationForm';
import { useAuth } from '@/hooks/useAuth';
import type { AppServicesPageService as Service } from '@/types/pages/content-pages';


const Services = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const mainServices: Service[] = [
    {
      icon: <Megaphone className="h-12 w-12 text-primary" />,
      title: 'Ads Publishing Services',
      description:
        'Strategic ad placement and management across platforms to maximize reach and return on investment.',
      basePrice: '£149',
      features: [
        'Campaign Strategy',
        'Ad Design',
        'Audience Targeting',
        'Budget Management',
        'Performance Analytics',
      ],
      subcategories: [
        {
          name: 'Google Ads Management',
          description: 'Search and display campaigns setup and optimization',
          price: '£199',
        },
        {
          name: 'Social Media Ads',
          description: 'Facebook, Instagram and X advertising campaigns',
          price: '£149',
        },
      ],
    },
    {
      icon: <FileText className="h-12 w-12 text-primary" />,
      title: 'Content Creation',
      description:
        'Engaging content that tells your story, connects with your audience, and drives meaningful engagement across platforms.',
      basePrice: '£79',
      features: [
        'Blog Writing',
        'User Generated Video',
        'Copywriting',
        'Social Media Content',
        'Email Campaigns',
        'Content Strategy',
      ],
      subcategories: [
        {
          name: 'Blog Writing',
          description: 'SEO-optimized blog posts and article writing',
          price: '£49',
        },
        {
          name: 'User Generated Video',
          description: 'Promotional videos, explainers, and social media content',
          price: '£199',
        },
        {
          name: 'Copywriting',
          description: 'Sales copy, email campaigns, and marketing content',
          price: '£59',
        },
      ],
    },
    {
      icon: <Users className="h-12 w-12 text-primary" />,
      title: 'Social Media Management',
      description:
        'Comprehensive management of your social media presence to grow brand awareness and engagement.',
      basePrice: '£129',
      features: [
        'Profile Optimization',
        'Content Scheduling',
        'Community Engagement',
        'Analytics & Reporting',
        'Hashtag Strategy',
        'Platform Monitoring',
      ],
      subcategories: [
        {
          name: 'Facebook Management',
          description: 'Daily posting and community interaction',
          price: '£119',
        },
        {
          name: 'Instagram Management',
          description: 'Visual storytelling and audience growth',
          price: '£129',
        },
        {
          name: 'LinkedIn Management',
          description: 'Professional networking and content strategy',
          price: '£139',
        },
      ],
    },
    {
      icon: <Code className="h-12 w-12 text-primary" />,
      title: 'Web Development',
      description:
        'Full-stack web development services to bring your digital vision to life with modern technologies and best practices.',
      basePrice: '£299',
      features: [
        'Frontend Development',
        'Backend Development',
        'E-commerce Solutions',
        'API Integration',
        'Database Design',
        'Performance Optimization',
      ],
      subcategories: [
        {
          name: 'Frontend Development',
          description: 'React, Vue, Angular, and modern JavaScript frameworks',
          price: '£199',
        },
        {
          name: 'Backend Development',
          description: 'Node.js, Python, PHP, database design, and API development',
          price: '£299',
        },
        {
          name: 'E-commerce Development',
          description: 'Online stores, payment integration, and shopping cart solutions',
          price: '£499',
        },
      ],
      popular: true,
    },
    {
      icon: <Palette className="h-12 w-12 text-primary" />,
      title: 'Web Design',
      description:
        'Beautiful, responsive, and user-friendly designs that convert visitors into customers and enhance user experience.',
      basePrice: '£199',
      features: [
        'UI/UX Design',
        'Responsive Design',
        'Landing Pages',
        'Brand Identity',
        'Prototyping',
        'User Testing',
      ],
      subcategories: [
        {
          name: 'UI/UX Design',
          description: 'User interface and user experience design services',
          price: '£149',
        },
        {
          name: 'Responsive Design',
          description: 'Mobile-first and cross-device compatible designs',
          price: '£199',
        },
        {
          name: 'Landing Pages',
          description: 'High-converting landing page design and development',
          price: '£99',
        },
      ],
    },
    {
      icon: <PenTool className="h-12 w-12 text-primary" />,
      title: 'Graphics Design',
      description:
        'Professional visual design services to establish your brand identity and create stunning marketing materials.',
      basePrice: '£99',
      features: [
        'Logo Design',
        'Brand Identity',
        'Print Design',
        'Social Media Graphics',
        'Marketing Materials',
        'Packaging Design',
      ],
      subcategories: [
        {
          name: 'Logo Design',
          description: 'Brand identity and logo creation services',
          price: '£79',
        },
        {
          name: 'Print Design',
          description: 'Brochures, business cards, and marketing materials',
          price: '£59',
        },
        {
          name: 'Social Media Graphics',
          description: 'Posts, banners, and promotional graphics for social platforms',
          price: '£39',
        },
      ],
    },
    {
      icon: <Search className="h-12 w-12 text-primary" />,
      title: 'SEO',
      description:
        'Search engine optimization strategies to improve your online visibility and drive organic traffic to your website.',
      basePrice: '£149',
      features: [
        'Technical SEO',
        'Local SEO',
        'Content SEO',
        'Keyword Research',
        'Link Building',
        'SEO Audits',
      ],
      subcategories: [
        {
          name: 'Technical SEO',
          description: 'Site optimization, speed improvements, and technical audits',
          price: '£199',
        },
        {
          name: 'Local SEO',
          description: 'Google My Business optimization and local search visibility',
          price: '£99',
        },
        {
          name: 'Content SEO',
          description: 'Keyword research and content optimization strategies',
          price: '£79',
        },
      ],
      popular: true,
    },
    {
      icon: <Megaphone className="h-12 w-12 text-primary" />,
      title: 'Digital Marketing',
      description:
        'Comprehensive digital marketing strategies to grow your online presence and reach your target audience effectively.',
      basePrice: '£199',
      features: [
        'Social Media Marketing',
        'PPC Advertising',
        'Email Marketing',
        'Influencer Marketing',
        'Analytics & Reporting',
        'Strategy Development',
      ],
      subcategories: [
        {
          name: 'Social Media Marketing',
          description: 'Facebook and Instagram, LinkedIn, and Twitter marketing',
          price: '£149',
        },
        {
          name: 'PPC Advertising',
          description: 'Google Ads, Facebook Ads, Instagram Ads, and paid advertising campaigns',
          price: '£299',
        },
        {
          name: 'Email Marketing',
          description: 'Email campaigns, automation, and newsletter management',
          price: '£99',
        },
      ],
    },
    {
      icon: <Smartphone className="h-12 w-12 text-primary" />,
      title: 'Mobile App Development',
      description:
        'Native and cross-platform mobile applications that provide exceptional user experiences on iOS and Android.',
      basePrice: '£999',
      features: [
        'iOS Development',
        'Android Development',
        'Cross-Platform Apps',
        'App Store Optimization',
        'Push Notifications',
        'Analytics Integration',
      ],
      subcategories: [
        {
          name: 'iOS Development',
          description: 'Native iOS apps using Swift and Objective-C',
          price: '£999',
        },
        {
          name: 'Android Development',
          description: 'Native Android apps using Java and Kotlin',
          price: '£999',
        },
        {
          name: 'Cross-Platform Development',
          description: 'React Native, Flutter, and hybrid app solutions',
          price: '£799',
        },
      ],
    },
  ];

  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const isFormOpen = selectedService !== null;

  const handleServiceAction = (service: Service) => {
    if (service.title === 'Ads Publishing Services') {
      navigate(user ? '/dashboard' : '/auth?tab=signin');
      return;
    }

    setSelectedService(service);
  };

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-5xl lg:text-6xl font-bold font-poppins">
            Professional Digital Services
          </h1>
          <p className="text-xl md:text-2xl mb-8 opacity-90 max-w-3xl mx-auto">
            From web development to digital marketing, we provide comprehensive solutions to help
            your business thrive online.
          </p>
          <a href="https://cal.com/adverteese/30min">
            <Button
              size="lg"
              variant="secondary"
              className="text-lg text-white px-8 py-3 bg-primary"
            >
              Get Started Today
            </Button>
          </a>
        </div>
      </section>

      {/* Services Grid */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4">
              Our Service Categories
            </h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              Professional digital services designed to help your business grow and succeed in the
              digital landscape.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {mainServices.map((service, index) => (
              <Card
                key={index}
                className="shadow-card hover:shadow-primary transition-all duration-300 relative overflow-hidden"
              >
                {service.popular && (
                  <Badge className="absolute top-4 right-4 bg-primary text-primary-foreground">
                    Popular
                  </Badge>
                )}
                <CardHeader className="pb-4">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex items-center gap-4">
                      {service.icon}
                      <div>
                        <CardTitle className="text-2xl">{service.title}</CardTitle>
                        <div className="flex items-center gap-2 mt-2">
                          <span className="text-2xl font-bold text-primary">
                            {service.basePrice}
                          </span>
                          <span className="text-muted-foreground">starting from</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <CardDescription className="text-base leading-relaxed">
                    {service.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Main Features */}
                  <div>
                    <h4 className="font-semibold mb-3 text-foreground">Included Services:</h4>
                    <div className="grid grid-cols-2 gap-2">
                      {service.features.map((feature, idx) => (
                        <div key={idx} className="flex items-center text-sm">
                          <CheckCircle className="h-4 w-4 text-primary mr-2 flex-shrink-0" />
                          {feature}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Subcategories */}
                  <div>
                    <h4 className="font-semibold mb-3 text-foreground">Specialized Services:</h4>
                    <div className="space-y-3">
                      {service.subcategories.map((sub, idx) => (
                        <div
                          key={idx}
                          className="border border-border rounded-lg p-3 bg-background/50"
                        >
                          <div className="flex items-center justify-between mb-1">
                            <h5 className="font-medium text-sm">{sub.name}</h5>
                            <span className="text-primary font-semibold text-sm">{sub.price}</span>
                          </div>
                          <p className="text-xs text-muted-foreground">{sub.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex pt-4">
                    <Button className="flex-1" onClick={() => handleServiceAction(service)}>
                      {service.title === 'Ads Publishing Services' ? 'Start Now' : 'Request Service'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
      <ConsultationForm
        service={selectedService}
        open={isFormOpen}
        onOpenChange={(open) => {
          if (!open) setSelectedService(null);
        }}
      />

      <Footer />
    </div>
  );
};

export default Services;



