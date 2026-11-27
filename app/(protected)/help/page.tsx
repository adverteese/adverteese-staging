'use client';

import { DashboardLayout } from '@/components/dashboard/EnhancedDashboardLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { useDebouncedCallback } from '@/hooks/useDebounced';
import { Input } from '@/components/ui/input';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { HelpCircle, MessageCircle, BookOpen, Video, Search, Mail, Clock } from 'lucide-react';

const Help = () => {
  const faqs = [
    {
      question: 'How do I create my first ad?',
      answer:
        "Navigate to the 'Create Ad' section from your dashboard. Fill in the required information including title, description, and category. You can preview your ad before submitting it for approval.",
    },
    {
      question: 'How long does ad approval take?',
      answer:
        'Ad approval typically takes 24-48 hours. Our team reviews each ad to ensure it meets our quality guidelines and complies with our terms of service.',
    },
    {
      question: "Can I edit my ad after it's published?",
      answer:
        "Yes, you can edit most aspects of your ad even after it's published. Some changes may require re-approval, which will be clearly indicated in the interface.",
    },
    {
      question: 'What payment methods do you accept?',
      answer:
        'We accept all major credit cards, PayPal, and various local payment methods depending on your region. All payments are processed securely.',
    },
    {
      question: 'How do I upgrade my subscription?',
      answer:
        "Go to your Billing section and select 'Upgrade Plan'. You can compare features and pricing, then choose the plan that best fits your needs.",
    },
    {
      question: 'Can I cancel my subscription anytime?',
      answer:
        'Yes, you can cancel your subscription at any time from the Billing section. Your ads will remain active until the end of your current billing period.',
    },
  ];

  const helpCategories = [
    {
      title: 'Getting Started',
      icon: BookOpen,
      description: 'Learn the basics of creating and managing your ads',
      articles: 8,
    },
    {
      title: 'Account Management',
      icon: HelpCircle,
      description: 'Manage your profile, billing, and subscription settings',
      articles: 12,
    },
    {
      title: 'Ad Creation',
      icon: MessageCircle,
      description: 'Best practices for creating effective advertisements',
      articles: 15,
    },
    {
      title: 'Analytics & Reporting',
      icon: Video,
      description: 'Understanding your ad performance and metrics',
      articles: 6,
    },
  ];

  const [searchInput, setSearchInput] = useState('');
  const [filteredCategories, setFilteredCategories] = useState(helpCategories);
  const [filteredFaqs, setFilteredFaqs] = useState(faqs);

  const handleSearch = () => {
    const query = searchInput.trim().toLowerCase();
    if (!query) {
      setFilteredCategories(helpCategories);
      setFilteredFaqs(faqs);
      return;
    }

    const categories = helpCategories.filter(
      (category) =>
        category.title.toLowerCase().includes(query) ||
        category.description.toLowerCase().includes(query),
    );

    const faqResults = faqs.filter(
      (faq) =>
        faq.question.toLowerCase().includes(query) || faq.answer.toLowerCase().includes(query),
    );

    setFilteredCategories(categories);
    setFilteredFaqs(faqResults);
  };

  const debouncedHandleSearch = useDebouncedCallback(handleSearch, 300);

  return (
    <DashboardLayout title="Help Center" subtitle="Find answers to your questions and get support">
      {' '}
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Search */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center space-x-2">
              <Search className="w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search for help articles, features, or topics..."
                className="flex-1"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  debouncedHandleSearch();
                }}
              />
              <Button onClick={handleSearch}>Search</Button>
            </div>
          </CardContent>
        </Card>

        {/* Help Categories */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCategories.map((category) => (
            <Card key={category.title} className="hover:shadow-md transition-shadow cursor-pointer">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <category.icon className="w-5 h-5 text-primary" />
                  <span>{category.title}</span>
                  <Badge variant="secondary">{category.articles}</Badge>
                </CardTitle>
                <p className="text-sm text-muted-foreground">{category.description}</p>
              </CardHeader>
            </Card>
          ))}
        </div>

        {/* Frequently Asked Questions */}
        <Card>
          <CardHeader>
            <CardTitle>Frequently Asked Questions</CardTitle>
            <p className="text-sm text-muted-foreground">Quick answers to common questions</p>
          </CardHeader>
          <CardContent>
            <Accordion type="single" collapsible className="w-full">
              {filteredFaqs.map((faq, index) => (
                <AccordionItem key={index} value={`item-${index}`}>
                  <AccordionTrigger className="text-left">{faq.question}</AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>

        {/* Contact Support */}
        <div className="grid grid-cols-1 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Mail className="w-5 h-5 text-primary" />
                <span>Email Support</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Get help via email for non-urgent questions
              </p>
              <div className="flex items-center space-x-2 text-sm">
                <Clock className="w-4 h-4" />
                <span>Response within 24 hours</span>
              </div>
              <Button asChild variant="outline" className="w-full">
                <a href="/support">
                  <Mail className="w-4 h-4 mr-2" />
                  Create a Support Ticket
                </a>
              </Button>
            </CardContent>
          </Card>

        </div>

        {/* Quick Actions */}
        <Card>
          <CardHeader>
            <CardTitle>Still need help?</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm">
                <BookOpen className="w-4 h-4 mr-2" />
                View Documentation
              </Button>
              <Button variant="outline" size="sm">
                <Video className="w-4 h-4 mr-2" />
                Watch Tutorials
              </Button>
              <Button variant="outline" size="sm">
                <MessageCircle className="w-4 h-4 mr-2" />
                Community Forum
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
};

export default Help;
