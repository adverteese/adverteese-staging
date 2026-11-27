'use client';

import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Badge } from '@/components/ui/badge';
import { MultiCurrencyPricing } from '@/components/pricing/MultiCurrencyPricing';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

const FAQ_ITEMS = [
  {
    id: 'change-plans',
    question: 'Can I change plans anytime?',
    answer:
      "Yes! You can upgrade or downgrade your plan at any time. Changes take effect immediately, and you'll be charged or credited proportionally.",
  },
  {
    id: 'downgrade',
    question: 'What happens to my ads if I downgrade?',
    answer:
      "Your existing ads will remain active—paid subscriptions include unlimited ads and platform access, even if you switch tiers. If your subscription expires entirely, ads become read-only and will automatically expire unless manually overridden by an admin.",
  },
  {
    id: 'platforms',
    question: 'Which advertising platforms do you support?',
    answer:
      'We support every platform currently available on Adverteese: Google Ads, Facebook Ads, Instagram Ads, TikTok Ads, and YouTube Ads. All paid subscription tiers include full access to each platform with no caps.',
  },
  {
    id: 'trial',
    question: 'Is there a free trial?',
    answer:
      'Yes! All paid plans come with a 7-day free trial. You can cancel anytime during the trial period without being charged.',
  },
  {
    id: 'payments',
    question: 'What payment methods do you accept?',
    answer:
      'We accept all major credit and debit cards through Stripe. All payments are secure and encrypted.',
  },
];

const Pricing = () => {
  const selectedCurrency = 'USD';
  const selectedPlatform = 'Stripe';

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="py-16 text-center">
        <div className="max-w-4xl mx-auto px-4">
          <h1 className="text-5xl font-bold mb-6">
            Subscription Plans for <span className="text-primary">Generative Advertising</span>
          </h1>
          <p className="text-xl text-muted-foreground mb-8">
            Every plan is a monthly subscription that bundles platform access with AI-generated ad
            creatives. Upgrade to the top tier when you&apos;re ready for Generative AI to orchestrate
            campaigns on your behalf.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Badge variant="secondary" className="text-sm">
              ✨ Platform access + AI creatives included
            </Badge>
            <Badge variant="secondary" className="text-sm">
              🤖 Generative AI unlocks on the Elite tier
            </Badge>
            <Badge variant="secondary" className="text-sm">
              💳 Stripe billing · USD only
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-4">
            Free plan: publish to the Adverteese ads page only. Paid plans unlock unlimited
            publishing across every Adverteese-supported platform plus AI creative production.
          </p>
        </div>
      </section>

      {/* Pricing Plans */}
      <section className="py-12">
        <div className="max-w-6xl mx-auto px-4">
          <MultiCurrencyPricing
            selectedCurrency={selectedCurrency}
            selectedPlatform={selectedPlatform}
          />
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-20 bg-muted/50">
        <div className="max-w-4xl mx-auto px-4">
          <h2 className="text-3xl font-bold text-center mb-12">Frequently Asked Questions</h2>

          <Accordion type="single" collapsible className="space-y-3">
            {FAQ_ITEMS.map((item) => (
              <AccordionItem
                key={item.id}
                value={item.id}
                className="rounded-2xl border border-border/60 bg-background/80 px-6 shadow-sm transition hover:border-border"
              >
                <AccordionTrigger className="text-left text-base font-semibold hover:no-underline">
                  {item.question}
                </AccordionTrigger>
                <AccordionContent className="text-muted-foreground">
                  {item.answer}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Pricing;
