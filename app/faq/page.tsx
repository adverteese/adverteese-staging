'use client';

import { useState } from 'react';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Input } from '@/components/ui/input';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Card, CardContent } from '@/components/ui/card';
import { Search, HelpCircle, CreditCard, Settings, Shield } from 'lucide-react';

const FAQ = () => {
  const [searchTerm, setSearchTerm] = useState('');

  const faqCategories = [
    {
      title: 'General',
      icon: HelpCircle,
      questions: [
        {
          question: 'What is Adverteese?',
          answer:
            'Adverteese is a comprehensive advertising platform that allows businesses to create, publish, and manage impactful ads. Our platform offers both manual ad creation and AI-powered ad generation to help you reach your target audience effectively.',
        },
        {
          question: 'How do I get started with Adverteese?',
          answer:
            'Getting started is simple! Sign up for an account, choose a subscription plan that fits your needs, and start creating your first ad. You can either create ads manually or use our AI-powered ad generator for quick, professional results.',
        },
        {
          question: 'What types of ads can I create?',
          answer:
            'You can create various types of ads including display ads, promotional banners, service advertisements, and business listings. Each ad can include images, descriptions, call-to-action buttons, business hours, and social media links depending on your subscription plan.',
        },
        {
          question: 'How are my ads displayed to users?',
          answer:
            'Active and approved ads are displayed on our public ads page at /ads. Users can browse ads by category, filter by services, and discover businesses through our platform. Each ad gets a unique public URL for direct sharing.',
        },
      ],
    },
    {
      title: 'Billing & Subscriptions',
      icon: CreditCard,
      questions: [
        {
          question: 'What subscription plans are available?',
          answer:
            'We offer Free, Basic and Premium plans, plus custom Enterprise plans arranged with our team. Paid plans include more ads and AI credits. Visit our pricing page to compare them.',
        },
        {
          question: 'Can I upgrade or downgrade my plan?',
          answer:
            'Yes. You can choose a different plan on our pricing page at any time. If you need help changing your plan, contact our support team.',
        },
        {
          question: 'What happens to my ads if I cancel my subscription?',
          answer:
            "When a paid plan ends, your account moves to the Free plan and paid features switch off. Your plan history is kept, and you can renew at any time to switch them back on. Free plan ads show a 'Free' badge and have limited features.",
        },
        {
          question: 'Do you offer refunds?',
          answer:
            "Subscriptions are non-refundable once a billing cycle begins, except in the case of a verified billing error or a technical outage. You can try the platform on our Free plan first. Plans do not renew automatically. You pay for a month or a year and keep access until the end of the period you paid for; if you don't renew, your account moves to the Free plan. If you think you were charged in error, please contact our support team.",
        },
      ],
    },
    {
      title: 'Technical Support',
      icon: Settings,
      questions: [
        {
          question: 'What image formats are supported?',
          answer:
            'We support JPEG, PNG, and WebP image formats for ad uploads. Images must be under 2MB in size and we recommend using high-quality images for the best results.',
        },
        {
          question: 'How does the AI ad generator work?',
          answer:
            'Adverteese runs a closed-loop AI system that generates multi-variant copy, visuals, and video assets, deploys them to Meta, Google, and TikTok through Supabase-tracked campaigns, measures CTR, CPC, ROAS, engagement, and view time, then feeds those insights back into new prompts. The cycle continuously regenerates stronger ads while keeping marketers in control with human oversight when needed.',
        },
        {
          question: "Can I edit ads after they're published?",
          answer:
            'Yes, you can edit your ads at any time from your dashboard. Changes to published ads may require admin approval depending on the extent of modifications.',
        },
        {
          question: 'How do I track my ad performance?',
          answer:
            'Your dashboard provides comprehensive analytics including views, clicks, engagement rates, and performance metrics. Premium subscribers get access to advanced analytics and detailed insights.',
        },
      ],
    },
    {
      title: 'Account & Security',
      icon: Shield,
      questions: [
        {
          question: 'How do I reset my password?',
          answer:
            "Click the 'Forgot Password' link on the login page and enter your email address. We'll send you a secure link to reset your password. Make sure to check your spam folder if you don't see the email.",
        },
        {
          question: 'Is my data secure?',
          answer:
            'Yes, we take data security seriously. All data is encrypted in transit and at rest. We comply with GDPR and other privacy regulations to ensure your information is protected.',
        },
        {
          question: 'Can I delete my account?',
          answer:
            'Yes, you can delete your account at any time from your account settings. This action is permanent and will remove all your ads, data, and subscription information.',
        },
        {
          question: 'How do I contact support?',
          answer:
            'You can reach our support team through the contact form on our website, by emailing us directly, or by creating a support ticket from your dashboard. We typically respond within 24 hours.',
        },
      ],
    },
  ];

  const filteredCategories = faqCategories
    .map((category) => ({
      ...category,
      questions: category.questions.filter(
        (q) =>
          q.question.toLowerCase().includes(searchTerm.toLowerCase()) ||
          q.answer.toLowerCase().includes(searchTerm.toLowerCase()),
      ),
    }))
    .filter((category) => category.questions.length > 0);

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="text-black dark:text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-4xl md:text-5xl  font-bold mb-4 font-poppins">
            Frequently Asked Questions
          </h1>
          <p className="text-xl mb-8 opacity-90">
            Find answers to common questions about Adverteese
          </p>
        </div>
      </section>

      <section className="py-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Search Bar */}
          <Card className="bg-gradient-card shadow-card mb-8">
            <CardContent className="p-6">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                <Input
                  placeholder="Search frequently asked questions..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </CardContent>
          </Card>

          {/* FAQ Categories */}
          <div className="space-y-8">
            {filteredCategories.map((category) => (
              <Card key={category.title} className="bg-gradient-card shadow-card">
                <CardContent className="p-6">
                  <div className="flex items-center mb-4">
                    <category.icon className="h-6 w-6 text-primary mr-3" />
                    <h2 className="text-2xl font-semibold">{category.title}</h2>
                  </div>

                  <Accordion type="single" collapsible className="w-full">
                    {category.questions.map((faq, index) => (
                      <AccordionItem key={index} value={`${category.title}-${index}`}>
                        <AccordionTrigger className="text-left">{faq.question}</AccordionTrigger>
                        <AccordionContent className="text-muted-foreground">
                          {faq.answer}
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* No Results */}
          {filteredCategories.length === 0 && searchTerm && (
            <Card className="bg-gradient-card shadow-card">
              <CardContent className="p-8 text-center">
                <Search className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-xl font-semibold mb-2">No results found</h3>
                <p className="text-muted-foreground mb-4">
                  We couldn't find any questions matching "{searchTerm}". Try different keywords or
                  browse our categories above.
                </p>
                <p className="text-sm text-muted-foreground">
                  Still can't find what you're looking for?{' '}
                  <a href="/contact" className="text-primary hover:underline">
                    Contact our support team
                  </a>
                </p>
              </CardContent>
            </Card>
          )}

          {/* Contact CTA */}
          <Card className="bg-gradient-card shadow-card mt-12">
            <CardContent className="p-8 text-center">
              <h3 className="text-2xl font-semibold mb-4">Still have questions?</h3>
              <p className="text-muted-foreground mb-6">
                Our support team is here to help you succeed with your advertising campaigns.
              </p>
              <a
                href="/contact"
                className="inline-flex items-center px-6 py-3 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors"
              >
                Contact Support
              </a>
            </CardContent>
          </Card>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default FAQ;
