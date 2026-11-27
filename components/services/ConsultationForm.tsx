// @ts-nocheck
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useSecureForm } from '@/hooks/useSecureForm';
import { commonSchemas } from '@/components/security/InputValidator';
import { Send } from 'lucide-react';
import { toast } from 'sonner';
import HCaptcha, { HCaptchaRef } from '@/components/security/HCaptcha';

interface Subcategory {
  name: string;
  description?: string;
  price?: string;
}

interface Service {
  title: string;
  subcategories: Subcategory[];
}

interface ConsultationFormProps {
  service: Service | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ConsultationForm = ({ service, open, onOpenChange }: ConsultationFormProps) => {
  const hcaptchaRef = useRef<HCaptchaRef>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const { data, errors, isSubmitting, updateField, handleSubmit, reset } = useSecureForm({
    schema: {
      name: commonSchemas.name,
      email: commonSchemas.email,
      subcategory: [{ required: true, message: 'Please select a service type' }],
      budget: [
        { required: true, message: 'Budget is required' },
        { pattern: /^\d+(?:\.\d{1,2})?$/, message: 'Budget must be a number' },
      ],
      message: [{ maxLength: 1000, message: 'Message cannot exceed 1000 characters' }],
    },
    initialData: { name: '', email: '', subcategory: '', budget: '', message: '' },
    fieldTypes: { budget: 'number' },
    onSubmit: async (secureData) => {
      if (!service) return;
      if (!captchaToken) {
        toast.error('Please verify you are human');
        return;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        controller.abort();
        toast.error('Request is taking too long.');
      }, 10000);
      try {
        const { error } = await supabase.functions.invoke('send-service-consultation-email', {
          body: {
            captchaToken,
            name: secureData.name,
            email: secureData.email,
            service: service.title,
            subcategory: secureData.subcategory,
            budget: secureData.budget,
            message: secureData.message,
          },
          // @ts-expect-error signal is currently not typed in supabase
          signal: controller.signal,
        });

        if (error) throw error;

        toast.success('Request sent successfully!');
        onOpenChange(false);
      } catch (error: unknown) {
        const err = error as Error & {
          status?: number;
          context?: { status?: number; url?: string };
          url?: string;
          name?: string;
        };
        if (err.name === 'AbortError') {
          return;
        }
        const status = err.status ?? err.context?.status;
        const url = err.context?.url || err.url;
        // Provide error details for debugging while showing a user-friendly message
        console.error('Error sending service request:', {
          error: err,
          status,
          url,
        });
        const isUnreachable =
          !status || status === 0 || err.message?.toLowerCase()?.includes('fetch');
        const message = isUnreachable
          ? 'Unable to reach the service. Please check your internet connection or try again later.'
          : err.message || 'Failed to send request. Please try again.';
        toast.error(message);
      } finally {
        clearTimeout(timeoutId);
        controller.abort();
      }
    },
  });

  const canSubmit = !isSubmitting && !!captchaToken;

  useEffect(() => {
    const loadSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (user) {
        const first = user.user_metadata?.first_name || '';
        const last = user.user_metadata?.last_name || '';
        const fullName = [first, last].filter(Boolean).join(' ');
        if (fullName) updateField('name', fullName);
        if (user.email) updateField('email', user.email);
      }
    };
    loadSession();
  }, [updateField]);

  useEffect(() => {
    if (!open) {
      reset();
      setCaptchaToken(null);
      hcaptchaRef.current?.resetCaptcha();
    }
  }, [open, reset]);

  const closeModal = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request Service{service ? `: ${service.title}` : ''}</DialogTitle>
          <DialogDescription>
            Provide your details and we'll contact you about this service.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="name">Name *</Label>
            <Input
              id="name"
              ref={nameInputRef}
              value={data.name || ''}
              onChange={(e) => updateField('name', e.target.value)}
              placeholder="Your name"
              required
            />
            {errors.name && <p className="text-sm text-destructive">{errors.name}</p>}
          </div>

          <div>
            <Label htmlFor="email">Email *</Label>
            <Input
              id="email"
              type="email"
              value={data.email || ''}
              onChange={(e) => updateField('email', e.target.value)}
              placeholder="your@email.com"
              required
            />
            {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
          </div>

          <div>
            <Label htmlFor="subcategory">Service Type *</Label>
            <Select
              value={data.subcategory || ''}
              onValueChange={(v) => updateField('subcategory', v)}
            >
              <SelectTrigger id="subcategory">
                <SelectValue placeholder="Select a service" />
              </SelectTrigger>
              <SelectContent>
                {service?.subcategories.map((sub) => (
                  <SelectItem key={sub.name} value={sub.name}>
                    {sub.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.subcategory && <p className="text-sm text-destructive">{errors.subcategory}</p>}
          </div>

          <div>
            <Label htmlFor="budget">Budget *</Label>
            <Input
              id="budget"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={data.budget || ''}
              onChange={(e) => updateField('budget', e.target.value)}
              placeholder="e.g. 500"
              required
            />
            {errors.budget && <p className="text-sm text-destructive">{errors.budget}</p>}
          </div>

          <div>
            <Label htmlFor="message">Message (optional)</Label>
            <Textarea
              id="message"
              value={data.message || ''}
              onChange={(e) => updateField('message', e.target.value)}
              rows={4}
            />
            {errors.message && <p className="text-sm text-destructive">{errors.message}</p>}
          </div>

          <div className="pt-2">
            <HCaptcha onVerify={setCaptchaToken} ref={hcaptchaRef} />
          </div>

          <div className="flex gap-2 pt-4">
            <Button type="button" variant="outline" onClick={closeModal} className="flex-1">
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!canSubmit}
              title={!captchaToken ? 'Please complete the CAPTCHA' : undefined}
              className="flex-1 gap-2"
            >
              {isSubmitting ? (
                'Sending...'
              ) : !captchaToken ? (
                'Complete CAPTCHA'
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Send Request
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ConsultationForm;
