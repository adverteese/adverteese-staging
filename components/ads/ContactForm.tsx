// @ts-nocheck
import { useEffect, useRef, useState } from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { MessageCircle, Send } from 'lucide-react';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';
import { toast } from 'sonner';
import { useSecureForm } from '@/hooks/useSecureForm';
import { commonSchemas } from '@/components/security/InputValidator';

interface ContactFormProps {
  adId: string;
  adTitle: string;
  recipientId: string;
  triggerElement?: React.ReactNode;
}

interface ContactFormValues {
  subject: string;
  content: string;
  name: string;
  email: string;
}

export const ContactForm = ({ adId, adTitle, recipientId, triggerElement }: ContactFormProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { user } = useAuth();
  const captchaRef = useRef<HCaptchaRef>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  // Only shown when this ad's business chose to measure enquiries on Meta.
  // Off until the visitor ticks it themselves.
  const [metaReportingOn, setMetaReportingOn] = useState(false);
  const [metaConsent, setMetaConsent] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.rpc('meta_reporting_on_for_ad', { p_ad_id: adId });
        if (!cancelled) setMetaReportingOn(data === true);
      } catch {
        if (!cancelled) setMetaReportingOn(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, adId]);

  const {
    data: formData,
    errors,
    isSubmitting,
    updateField,
    handleSubmit,
    reset,
  } = useSecureForm({
    schema: {
      subject: [
        {
          required: true,
          minLength: 3,
          maxLength: 100,
          message: 'Subject must be between 3 and 100 characters',
        },
      ],
      content: [
        {
          required: true,
          minLength: 10,
          maxLength: 1000,
          message: 'Message must be between 10 and 1000 characters',
        },
      ],
      name: user ? [] : commonSchemas.name,
      email: user ? [] : commonSchemas.email,
    },
    initialData: {
      subject: '',
      content: '',
      name: '',
      email: '',
    } as ContactFormValues,
    onSubmit: async (secureData: ContactFormValues) => {
      try {
        if (!captchaToken) {
          toast.error('Please complete the captcha challenge.');
          return;
        }

        const { data: sessionData } = await supabase.auth.getSession();
        const sessionUserId = sessionData.session?.user?.id || null;

        if (user?.id) {
          if (!sessionUserId) {
            toast.error('Authentication required. Please refresh and try again.');
            return;
          }
          if (user.id !== sessionUserId) {
            console.error('Session user mismatch', {
              sessionUserId,
              authUserId: user.id,
            });
            toast.error('Authentication mismatch detected. Please refresh and try again.');
            return;
          }
        }

        // Prepare message data - sender_id is null for guest users
        const messageId = crypto.randomUUID();
        const messageData: Record<string, unknown> = {
          id: messageId,
          sender_id: user ? sessionUserId : null,
          recipient_id: recipientId,
          ad_id: adId,
          subject: secureData.subject,
          content: secureData.content,
        };

        if (!user) {
          messageData.sender_name = secureData.name;
          messageData.sender_email = secureData.email;
        }

        // Insert message into database
        const { error: messageError } = await supabase
          .from('messages')
          .insert(messageData, { returning: 'minimal' });

        if (messageError) {
          console.error('Database error:', messageError);
          throw new Error('Failed to send message. Please try again.');
        }

        // Prepare sender information
        const senderName = user
          ? `${user.user_metadata?.first_name || ''} ${user.user_metadata?.last_name || ''}`.trim() ||
            'User'
          : secureData.name;
        const senderEmail = user ? user.email : secureData.email;

        // Create notification for recipient (don't fail if this doesn't work)
        try {
          await supabase.from('notifications').insert({
            user_id: recipientId,
            type: 'message',
            title: 'New Message About Your Ad',
            content: `You received a new inquiry about "${adTitle}" from ${senderName}`,
            metadata: {
              messageId,
              adId,
              senderName,
              senderEmail,
              subject: secureData.subject,
              adTitle,
            },
          });
        } catch (notificationError) {
          console.error('Notification error:', notificationError);
        }

        // Send email notification (don't fail if this doesn't work)
        try {
          await supabase.functions.invoke('send-contact-email', {
            body: {
              to: recipientId,
              adTitle,
              senderName,
              senderEmail,
              subject: secureData.subject,
              content: secureData.content,
              captchaToken: captchaToken,
            },
          });
        } catch (emailError) {
          console.error('Email notification failed:', emailError);
        }

        // Only with the visitor's own tick: tell the business's Meta tracking that
        // an enquiry happened. No name, email or message is sent. Never blocks sending.
        if (metaReportingOn && metaConsent) {
          try {
            const fbclid = new URLSearchParams(window.location.search).get('fbclid');
            await supabase.functions.invoke('report-meta-conversion', {
              body: {
                messageId,
                consent: true,
                fbclid,
                sourceUrl: window.location.origin + window.location.pathname,
              },
            });
          } catch (reportError) {
            console.error('Enquiry report failed:', reportError);
          }
        }

        toast.success('Message sent successfully!');
        reset();
        captchaRef.current?.resetCaptcha();
        setCaptchaToken(null);
        setMetaConsent(false);
        setIsOpen(false);
      } catch (error: unknown) {
        console.error('Error sending message:', error);
        const message =
          error instanceof Error ? error.message : 'Failed to send message. Please try again.';
        toast.error(message);
      }
    },
  });

  const defaultTrigger = (
    <Button className="gap-2">
      <MessageCircle className="h-4 w-4" />
      Contact Advertiser
    </Button>
  );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>{triggerElement || defaultTrigger}</DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Contact About: {adTitle}</DialogTitle>
          <DialogDescription>
            Fill out the form below to send a message to the advertiser.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {!user && (
            <>
              <div>
                <Label htmlFor="name">Your Name *</Label>
                <Input
                  id="name"
                  value={formData.name || ''}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="Enter your name"
                  required
                />
                {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
              </div>
              <div>
                <Label htmlFor="email">Your Email *</Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email || ''}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="Enter your email"
                  required
                />
                {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
              </div>
            </>
          )}

          <div>
            <Label htmlFor="subject">Subject *</Label>
            <Input
              id="subject"
              value={formData.subject || ''}
              onChange={(e) => updateField('subject', e.target.value)}
              placeholder="What's this about?"
              required
            />
            {errors.subject && <p className="text-sm text-destructive">{errors.subject}</p>}
          </div>

          <div>
            <Label htmlFor="content">Message *</Label>
            <Textarea
              id="content"
              value={formData.content || ''}
              onChange={(e) => updateField('content', e.target.value)}
              placeholder="Write your message here..."
              rows={4}
              required
            />
            {errors.content && <p className="text-sm text-destructive">{errors.content}</p>}
          </div>

          {metaReportingOn && (
            <div className="flex items-start gap-3 rounded-md border p-3">
              <Checkbox
                id="meta-consent"
                checked={metaConsent}
                onCheckedChange={(value) => setMetaConsent(value === true)}
              />
              <Label htmlFor="meta-consent" className="text-sm font-normal leading-snug">
                Help this business see which ads lead to enquiries. If you tick this, Meta
                (Facebook and Instagram) is told that an enquiry happened, along with your
                IP address, your browser details, the ad-click ID from the link you used, and
                the time and page of your enquiry. Your name, email, phone number and message
                are never shared. If you leave this unticked, your enquiry is sent as normal.
                See our{' '}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">
                  Privacy Policy
                </a>
                .
              </Label>
            </div>
          )}

          <HCaptcha
            onVerify={(token: string) => setCaptchaToken(token)}
            onExpire={() => setCaptchaToken(null)}
            ref={captchaRef}
          />

          <div className="flex gap-2 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsOpen(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="flex-1 gap-2">
              {isSubmitting ? (
                'Sending...'
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Message
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
