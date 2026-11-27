'use client';

import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Calendar, Scale } from 'lucide-react';

const Terms = () => {
  const sections = [
    { id: 'acceptance', title: '1. Acceptance of Terms' },
    { id: 'description', title: '2. Description of Service' },
    { id: 'registration', title: '3. User Registration and Accounts' },
    { id: 'subscriptions', title: '4. Subscriptions and Payments' },
    { id: 'content', title: '5. User Content and Advertising' },
    { id: 'prohibited', title: '6. Prohibited Uses' },
    { id: 'intellectual', title: '7. Intellectual Property Rights' },
    { id: 'privacy', title: '8. Privacy Policy' },
    { id: 'termination', title: '9. Termination' },
    { id: 'disclaimers', title: '10. Disclaimers and Limitation of Liability' },
    { id: 'governing', title: '11. Governing Law' },
    { id: 'changes', title: '12. Changes to Terms' },
    { id: 'contact', title: '13. Contact Information' },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="py-16 text-black dark:text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Scale className="h-16 w-16 mx-auto mb-4 opacity-90" />
          <h1 className="text-4xl md:text-5xl font-bold mb-4 font-poppins">Terms of Service</h1>
          <p className="text-xl mb-4 opacity-90">Legal terms and conditions for using Adverteese</p>
          <div className="flex items-center justify-center text-sm opacity-75">
            <Calendar className="h-4 w-4 mr-2" />
            <span>Last updated: July 1, 2025</span>
          </div>
        </div>
      </section>

      <section className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Table of Contents - Sticky Sidebar */}
            <div className="lg:col-span-1">
              <Card className="shadow-card sticky top-8">
                <CardContent className="p-6">
                  <h3 className="font-semibold mb-4">Table of Contents</h3>
                  <nav className="space-y-2">
                    {sections.map((section) => (
                      <a
                        key={section.id}
                        href={`#${section.id}`}
                        className="block text-sm text-muted-foreground hover:text-primary transition-colors py-1 hover:underline"
                      >
                        {section.title}
                      </a>
                    ))}
                  </nav>
                </CardContent>
              </Card>
            </div>

            {/* Main Content */}
            <div className="lg:col-span-3">
              <Card className="shadow-card">
                <CardContent className="p-8">
                  <div className="prose prose-neutral dark:prose-invert max-w-none">
                    <section id="acceptance" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">1. Acceptance of Terms</h2>
                      <p className="text-muted-foreground mb-4">
                        By accessing and using Adverteese ("the Service"), you accept and agree to
                        be bound by the terms and provision of this agreement. If you do not agree
                        to abide by the above, please do not use this service.
                      </p>
                      <p className="text-muted-foreground">
                        These Terms of Service constitute a legally binding agreement between you
                        and Adverteese. Your use of the Service is also governed by our Privacy
                        Policy.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="description" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">2. Description of Service</h2>
                      <p className="text-muted-foreground mb-4">
                        Adverteese is a web-based advertising platform that allows users to create,
                        publish, and manage digital advertisements. Our services include:
                      </p>
                      <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                        <li>Manual ad creation tools</li>
                        <li>AI-powered ad generation</li>
                        <li>Ad publishing and management</li>
                        <li>Analytics and performance tracking</li>
                        <li>Subscription-based service tiers</li>
                      </ul>
                    </section>

                    <Separator className="my-8" />

                    <section id="registration" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">
                        3. User Registration and Accounts
                      </h2>
                      <p className="text-muted-foreground mb-4">
                        To use certain features of the Service, you must register for an account.
                        You agree to provide accurate, current, and complete information during
                        registration and to update such information as needed.
                      </p>
                      <p className="text-muted-foreground mb-4">
                        You are responsible for safeguarding your account credentials and for all
                        activities that occur under your account. You agree to notify us immediately
                        of any unauthorized use of your account.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="subscriptions" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">4. Subscriptions and Payments</h2>
                      <p className="text-muted-foreground mb-4">
                        Adverteese offers both free and paid subscription plans. Paid subscriptions
                        provide access to premium features and are billed on a recurring basis.
                      </p>
                      <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                        <li>Subscription fees are non-refundable except as required by law</li>
                        <li>You may cancel your subscription at any time</li>
                        <li>Price changes will be communicated with 30 days notice</li>
                        <li>Failed payments may result in service suspension</li>
                      </ul>
                    </section>

                    <Separator className="my-8" />

                    <section id="content" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">
                        5. User Content and Advertising
                      </h2>
                      <p className="text-muted-foreground mb-4">
                        You retain ownership of content you submit to the Service. By submitting
                        content, you grant us a worldwide, non-exclusive, royalty-free license to
                        use, display, and distribute your content in connection with the Service.
                      </p>
                      <p className="text-muted-foreground mb-4">
                        You represent that your content does not violate any third-party rights and
                        complies with applicable laws. We reserve the right to remove content that
                        violates these terms.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="prohibited" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">6. Prohibited Uses</h2>
                      <p className="text-muted-foreground mb-4">You may not use the Service for:</p>
                      <ul className="list-disc list-inside text-muted-foreground space-y-2 mb-4">
                        <li>Illegal activities or content</li>
                        <li>Spam or unsolicited communications</li>
                        <li>Misleading or deceptive advertising</li>
                        <li>Infringing intellectual property rights</li>
                        <li>Distributing malware or harmful code</li>
                        <li>Interfering with the Service's operation</li>
                      </ul>
                    </section>

                    <Separator className="my-8" />

                    <section id="intellectual" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">
                        7. Intellectual Property Rights
                      </h2>
                      <p className="text-muted-foreground mb-4">
                        The Service and its original content, features, and functionality are owned
                        by Adverteese and are protected by international copyright, trademark,
                        patent, trade secret, and other intellectual property laws.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="termination" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">9. Termination</h2>
                      <p className="text-muted-foreground mb-4">
                        We may terminate or suspend your account immediately, without prior notice,
                        for conduct that we believe violates these Terms or is harmful to other
                        users, us, or third parties.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="disclaimers" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">
                        10. Disclaimers and Limitation of Liability
                      </h2>
                      <p className="text-muted-foreground mb-4">
                        The Service is provided "as is" without warranties of any kind. We disclaim
                        all warranties, express or implied, including merchantability and fitness
                        for a particular purpose.
                      </p>
                      <p className="text-muted-foreground mb-4">
                        In no event shall Adverteese be liable for any indirect, incidental,
                        special, consequential, or punitive damages.
                      </p>
                    </section>

                    <Separator className="my-8" />

                    <section id="contact" className="mb-8">
                      <h2 className="text-2xl font-semibold mb-4">13. Contact Information</h2>
                      <p className="text-muted-foreground mb-4">
                        If you have any questions about these Terms of Service, please contact us
                        at:
                      </p>
                      <div className="bg-muted/50 p-4 rounded-lg">
                        <p className="text-muted-foreground">
                          Email: legal@adverteese.com
                          <br />
                        </p>
                      </div>
                    </section>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Terms;
