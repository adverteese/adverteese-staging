'use client';

import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Shield, Calendar, Lock, Eye, UserCheck, Database, Globe, Mail } from 'lucide-react';

const Privacy = () => {
  const sections = [
    { id: 'overview', title: 'Privacy Overview', icon: Shield },
    { id: 'information', title: 'Information We Collect', icon: Database },
    { id: 'usage', title: 'How We Use Information', icon: Eye },
    { id: 'sharing', title: 'Information Sharing', icon: Globe },
    { id: 'security', title: 'Data Security', icon: Lock },
    { id: 'rights', title: 'Your Rights', icon: UserCheck },
    { id: 'cookies', title: 'Cookies and Tracking', icon: Eye },
    { id: 'meta-measurement', title: 'Meta Ad Conversion Measurement', icon: Globe },
    { id: 'updates', title: 'Policy Updates', icon: Calendar },
    { id: 'contact', title: 'Contact Us', icon: Mail },
  ];

  const dataTypes = [
    {
      category: 'Account Information',
      items: ['Name', 'Email address', 'Password (encrypted)', 'Profile picture'],
      sensitive: false,
    },
    {
      category: 'Business Information',
      items: ['Company name', 'Business description', 'Contact details', 'Industry type'],
      sensitive: false,
    },
    {
      category: 'Usage Data',
      items: ['Login times', 'Feature usage', 'Ad performance metrics', 'Page views'],
      sensitive: false,
    },
    {
      category: 'Technical Data',
      items: ['IP address', 'Browser type', 'Device information', 'Cookies'],
      sensitive: true,
    },
    {
      category: 'Payment Information',
      items: ['Billing address', 'Payment method (last 4 digits)', 'Transaction history'],
      sensitive: true,
    },
  ];

  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="text-black dark:text-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Shield className="h-16 w-16 mx-auto mb-4 opacity-90" />
          <h1 className="text-4xl md:text-5xl font-bold mb-4 font-poppins">Privacy Policy</h1>
          <p className="text-xl mb-4 opacity-90">
            Your privacy and data protection are our priority
          </p>
          <div className="flex items-center justify-center text-sm opacity-75">
            <Calendar className="h-4 w-4 mr-2" />
            <span>Last updated: November 20, 2026</span>
          </div>
        </div>
      </section>

      <section className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            {/* Navigation Sidebar */}
            <div className="lg:col-span-1">
              <Card className="shadow-card sticky top-8">
                <CardContent className="p-6">
                  <h3 className="font-semibold mb-4">Quick Navigation</h3>
                  <nav className="space-y-2">
                    {sections.map((section) => (
                      <a
                        key={section.id}
                        href={`#${section.id}`}
                        className="flex items-center text-sm text-muted-foreground hover:text-primary transition-colors py-2 hover:underline"
                      >
                        <section.icon className="h-4 w-4 mr-2" />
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
                  <section id="overview" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Shield className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Privacy Overview</h2>
                    </div>
                    <div className="bg-primary/10 border border-primary/20 rounded-lg p-4 mb-4">
                      <p className="text-sm">
                        <strong>GDPR Compliant:</strong> We are committed to protecting your
                        personal data in accordance with the General Data Protection Regulation
                        (GDPR) and other applicable privacy laws.
                      </p>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      At Adverteese, we respect your privacy and are committed to protecting your
                      personal data. This privacy policy explains how we collect, use, and safeguard
                      your information when you use our advertising platform.
                    </p>
                    <p className="text-muted-foreground">
                      We believe in transparency and will only collect data that is necessary to
                      provide and improve our services.
                    </p>
                  </section>

                  <Separator className="my-8" />

                  <section id="information" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Database className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Information We Collect</h2>
                    </div>
                    <div className="grid gap-4">
                      {dataTypes.map((dataType) => (
                        <div key={dataType.category} className="border rounded-lg p-4">
                          <div className="flex items-center justify-between mb-2">
                            <h3 className="font-medium">{dataType.category}</h3>
                            {dataType.sensitive && (
                              <Badge variant="secondary" className="text-xs">
                                <Lock className="h-3 w-3 mr-1" />
                                Sensitive
                              </Badge>
                            )}
                          </div>
                          <ul className="text-sm text-muted-foreground space-y-1">
                            {dataType.items.map((item) => (
                              <li key={item} className="flex items-center">
                                <span className="w-1 h-1 bg-primary rounded-full mr-2" />
                                {item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </section>

                  <Separator className="my-8" />

                  <section id="usage" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Eye className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">How We Use Your Information</h2>
                    </div>
                    <div className="space-y-4">
                      <div className="border-l-4 border-primary pl-4">
                        <h4 className="font-medium mb-2">Service Provision</h4>
                        <p className="text-muted-foreground text-sm">
                          To provide, maintain, and improve our advertising platform services.
                        </p>
                      </div>
                      <div className="border-l-4 border-primary pl-4">
                        <h4 className="font-medium mb-2">Communication</h4>
                        <p className="text-muted-foreground text-sm">
                          To send you service updates, security alerts, and administrative messages.
                        </p>
                      </div>
                      <div className="border-l-4 border-primary pl-4">
                        <h4 className="font-medium mb-2">Analytics</h4>
                        <p className="text-muted-foreground text-sm">
                          To understand how our services are used and to improve user experience.
                        </p>
                      </div>
                      <div className="border-l-4 border-primary pl-4">
                        <h4 className="font-medium mb-2">Legal Compliance</h4>
                        <p className="text-muted-foreground text-sm">
                          To comply with applicable laws, regulations, and legal processes.
                        </p>
                      </div>
                    </div>
                  </section>

                  <Separator className="my-8" />

                  <section id="sharing" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Globe className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Information Sharing</h2>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      We do not sell your personal information. We share it only where it is needed to run Adverteese, and only as far as that purpose requires:
                    </p>
                    <ul className="space-y-3 text-muted-foreground mb-4">
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Service providers:</strong> companies that help us run the service, such as hosting and database, payment processing, email delivery, bot protection and AI tools used to help create ad content. They may use your information only to provide their service to us.</span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Advertising platforms you choose to connect:</strong> when you approve an ad, we send it, and the details needed to run it, to the platforms you connected (for example Meta, Google or TikTok). Those platforms handle it under their own privacy policies.</span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Legal and safety:</strong> where the law requires it, or to protect the rights, safety and security of our users, the public and Adverteese.</span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Business changes:</strong> if Adverteese is involved in a merger or sale, your information may transfer to the new owner, who must keep to this policy.</span>
                      </li>
                    </ul>
                  </section>

                  <Separator className="my-8" />

                  <section id="security" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Lock className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Data Security</h2>
                    </div>
                    <div className="bg-success/10 border border-success/20 rounded-lg p-4 mb-4">
                      <div className="flex items-center mb-2">
                        <Lock className="h-4 w-4 text-success mr-2" />
                        <span className="font-medium text-success">How We Protect Your Data</span>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        We use reputable cloud providers and sensible safeguards to protect your data.
                      </p>
                    </div>
                    <ul className="space-y-3 text-muted-foreground">
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Encryption:</strong> Data is encrypted in transit (TLS/HTTPS) and
                          at rest by our cloud infrastructure providers, Supabase and Stripe
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Access Controls:</strong> Role-based access controls limit who can
                          view or change data
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Payments:</strong> Card payments are processed by Stripe
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Compliance:</strong> We follow UK GDPR data protection practices
                        </span>
                      </li>
                    </ul>
                  </section>

                  <Separator className="my-8" />

                  <section id="rights" className="mb-8">
                    <div className="flex items-center mb-4">
                      <UserCheck className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Your Privacy Rights</h2>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      Under GDPR and other privacy laws, you have the following rights:
                    </p>
                    <div className="grid md:grid-cols-2 gap-4">
                      {[
                        {
                          title: 'Access',
                          description: 'Request a copy of your personal data',
                        },
                        {
                          title: 'Rectification',
                          description: 'Correct inaccurate personal data',
                        },
                        {
                          title: 'Erasure',
                          description: 'Request deletion of your personal data',
                        },
                        {
                          title: 'Portability',
                          description: 'Receive your data in a structured format',
                        },
                        {
                          title: 'Restriction',
                          description: 'Limit how we process your data',
                        },
                        {
                          title: 'Objection',
                          description: 'Object to processing for certain purposes',
                        },
                      ].map((right) => (
                        <div key={right.title} className="border rounded-lg p-4">
                          <h4 className="font-medium mb-1">{right.title}</h4>
                          <p className="text-sm text-muted-foreground">{right.description}</p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <Separator className="my-8" />

                  <section id="cookies" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Eye className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Cookies and Tracking</h2>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      Cookies and similar browser storage are small pieces of data saved on your device. We use them to make the site work and to remember your choices:
                    </p>
                    <ul className="space-y-3 text-muted-foreground mb-4">
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Essential:</strong> keeping you signed in, protecting forms against bots and abuse, and keeping the service secure. The site cannot work properly without these.</span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Preferences:</strong> remembering choices such as your cookie banner answer, display settings and items you have saved.</span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span><strong>Measurement:</strong> we do not currently use third-party analytics or advertising cookies on this site. If that changes, we will update this page and ask for your consent first where the law requires it.</span>
                      </li>
                    </ul>
                    <p className="text-muted-foreground mb-4">
                      You can accept or decline non-essential storage using the cookie banner, and you can clear or block cookies in your browser settings. Blocking essential cookies may stop parts of the site from working. The optional Meta conversion measurement described below is separate and only applies with your consent.
                    </p>
                  </section>

                  <Separator className="my-8" />

                  <section id="meta-measurement" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Globe className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Meta Ad Conversion Measurement</h2>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      Some businesses that advertise through Adverteese choose to switch on an
                      optional feature that tells Meta (Facebook and Instagram) when a visitor sends
                      an enquiry through that business&apos;s ad page on Adverteese. This helps the
                      business see which of its ads lead to enquiries. It is off by default.
                    </p>
                    <ul className="space-y-3 text-muted-foreground mb-4">
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Only with your consent:</strong> nothing is sent unless the
                          business has switched the feature on <em>and</em> you tick the consent box
                          next to the enquiry form.
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>What is sent to Meta:</strong> that an enquiry happened, the time
                          and page of the enquiry, the ad-click ID from the link you came through (if
                          there was one), your IP address and your browser details.
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>What is never sent:</strong> your name, email address, phone
                          number or the message you write.
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>If you do not tick the box:</strong> your enquiry is sent to the
                          business as normal and nothing is sent to Meta.
                        </span>
                      </li>
                      <li className="flex items-start">
                        <span className="w-2 h-2 bg-primary rounded-full mt-2 mr-3 flex-shrink-0" />
                        <span>
                          <strong>Who decides:</strong> the business that runs the ad chooses to use
                          this feature through its own Meta Pixel. Adverteese sends the event on that
                          business&apos;s behalf. Meta handles the information under its own{' '}
                          <a
                            href="https://www.facebook.com/privacy/policy/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline"
                          >
                            privacy policy
                          </a>
                          .
                        </span>
                      </li>
                    </ul>
                    <p className="text-muted-foreground">
                      To ask about or object to this processing, contact us using the details
                      below.
                    </p>
                  </section>

                  <Separator className="my-8" />

                  <section id="updates" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Calendar className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Policy Updates</h2>
                    </div>
                    <p className="text-muted-foreground mb-4">
                      We may update this policy from time to time, for example when our service or the law changes. The date at the top of this page shows when it was last updated. If we make a significant change, we will tell you by email or with a notice on the site before it takes effect. Continuing to use Adverteese after an update means you accept the updated policy.
                    </p>
                  </section>

                  <Separator className="my-8" />

                  <section id="contact" className="mb-8">
                    <div className="flex items-center mb-4">
                      <Mail className="h-6 w-6 text-primary mr-3" />
                      <h2 className="text-2xl font-semibold">Contact Our Privacy Team</h2>
                    </div>
                    <div className="bg-muted/50 rounded-lg p-6">
                      <p className="text-muted-foreground mb-4">
                        For any privacy-related questions or to exercise your rights, contact our
                        Data Protection Officer:
                      </p>
                      <div className="space-y-2 text-sm">
                        <p>
                          <strong>Email:</strong> privacy@adverteese.com
                        </p>
                        <p>
                          <strong>Response Time:</strong> We will respond within 30 days
                        </p>
                      </div>
                    </div>
                  </section>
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

export default Privacy;
