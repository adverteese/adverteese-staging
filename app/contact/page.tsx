'use client';

import React, { Suspense, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import Navigation from '@/components/ui/navigation';
import Footer from '@/components/ui/footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Mail, MapPin, Clock, Send, CheckCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import HCaptcha from '@/components/security/HCaptcha';

const Contact = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
    captchaToken: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    // Basic validation
    if (!formData.name || !formData.email || !formData.subject || !formData.message) {
      toast.error('Please fill in all fields');
      return;
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      toast.error('Please enter a valid email address');
      return;
    }

    if (!formData.captchaToken) {
      toast.error('Please complete the captcha');
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await supabase.functions.invoke('send-contact-form-email', {
        body: { ...formData, captchaToken: formData.captchaToken },
      });

      if (error) throw error;

      toast.success("Message sent successfully! We'll get back to you soon.");
      setIsSubmitted(true);
      setFormData({
        name: '',
        email: '',
        subject: '',
        message: '',
        captchaToken: '',
      });

      // Reset success state after 5 seconds
      setTimeout(() => setIsSubmitted(false), 5000);
    } catch (error: unknown) {
      console.error('Contact form error:', error);
      let errorMessage = 'Failed to send message. Please try again or contact us directly.';

      if (error instanceof Error && error.message) {
        errorMessage = error.message;
      } else if (error instanceof Response) {
        try {
          const data = await error.json();
          errorMessage =
            data?.error?.details ||
            data?.error?.message ||
            data?.details ||
            data?.message ||
            errorMessage;
        } catch {
          // Ignore JSON parsing errors
        }
      } else if (typeof error === 'object' && error !== null) {
        const err = error as { message?: string; details?: string };
        errorMessage = err.message || err.details || errorMessage;
      }

      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Suspense fallback={null}>
        <Navigation />
      </Suspense>

      <div className="text-center py-12">
        <h1 className="text-5xl lg:text-6xl font-bold font-poppins bg-gradient-to-r from-foreground via-foreground/80 to-foreground/60 bg-clip-text text-transparent mb-6 leading-tight">
          Contact
        </h1>
        <p className="text-xl text-muted-foreground max-w-3xl mx-auto leading-relaxed font-inter">
          Get in touch with our team
        </p>
      </div>

      <section className="py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12">
            <Card className="shadow-card">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {isSubmitted ? (
                    <>
                      <CheckCircle className="h-5 w-5 text-green-600" />
                      Message Sent Successfully!
                    </>
                  ) : (
                    <>
                      <Send className="h-5 w-5" />
                      Send us a message
                    </>
                  )}
                </CardTitle>
                {isSubmitted && (
                  <p className="text-sm text-green-600">
                    Thank you for contacting us. We'll get back to you within 24 hours.
                  </p>
                )}
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Input
                      name="name"
                      placeholder="Your Name"
                      value={formData.name}
                      onChange={handleInputChange}
                      required
                      className="transition-all focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="space-y-2">
                    <Input
                      name="email"
                      placeholder="Email Address"
                      type="email"
                      value={formData.email}
                      onChange={handleInputChange}
                      required
                      className="transition-all focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="space-y-2">
                    <Input
                      name="subject"
                      placeholder="Subject"
                      value={formData.subject}
                      onChange={handleInputChange}
                      required
                      className="transition-all focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="space-y-2">
                    <Textarea
                      name="message"
                      placeholder="Your Message"
                      rows={6}
                      value={formData.message}
                      onChange={handleInputChange}
                      required
                      className="transition-all focus:ring-2 focus:ring-primary/20 resize-none"
                    />
                  </div>

                  <HCaptcha
                    onVerify={(token: string) =>
                      setFormData((prev) => ({ ...prev, captchaToken: token }))
                    }
                    onExpire={() => setFormData((prev) => ({ ...prev, captchaToken: '' }))}
                  />

                  <Button
                    type="submit"
                    className="w-full transition-all hover:scale-[1.02]"
                    disabled={isSubmitting || isSubmitted || !formData.captchaToken}
                    title={!formData.captchaToken ? 'Please complete the CAPTCHA' : undefined}
                  >
                    {isSubmitting ? (
                      <>
                        <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                        Sending...
                      </>
                    ) : isSubmitted ? (
                      <>
                        <CheckCircle className="h-4 w-4 mr-2" />
                        Sent Successfully
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4 mr-2" />
                        Send Message
                      </>
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <div className="space-y-4 lg:space-y-6">
              <Card className="shadow-card">
                <CardContent className="p-6">
                  <div className="flex items-center space-x-4">
                    <Mail className="h-6 w-6 text-primary" />
                    <div>
                      <h3 className="font-semibold">Email</h3>
                      <p className="text-muted-foreground">admin@adverteese.com</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-card">
                <CardContent className="p-6">
                  <div className="flex items-center space-x-4">
                    <Clock className="h-6 w-6 text-primary" />
                    <div>
                      <h3 className="font-semibold">Business Hours</h3>
                      <p className="text-muted-foreground">Mon-Fri: 9:00 AM - 4:00 PM (UK time)</p>
                      <p className="text-muted-foreground text-sm">Response within 24 hours</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="shadow-card">
                <CardContent className="p-6">
                  <div className="flex items-center space-x-4">
                    <MapPin className="h-6 w-6 text-primary" />
                    <div>
                      <h3 className="font-semibold">Office</h3>
                      <p className="text-muted-foreground">
                        39, Spoolers Road, Paisley, Scotland, United Kingdom
                      </p>
                    </div>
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

export default Contact;
