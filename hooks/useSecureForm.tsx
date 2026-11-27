import { useState, useCallback, useRef } from 'react';
import { InputValidator, ValidationSchema } from '@/components/security/InputValidator';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

interface UseSecureFormOptions {
  schema: ValidationSchema;
  initialData?: Record<string, string>;
  onSubmit?: (data: Record<string, string>) => Promise<void> | void;
  fieldTypes?: Record<string, string>;
}

export const useSecureForm = ({
  schema,
  initialData = {},
  onSubmit,
  fieldTypes = {},
}: UseSecureFormOptions) => {
  const [data, setData] = useState<Record<string, string>>(initialData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const initialDataRef = useRef(initialData);
  initialDataRef.current = initialData;

  const updateField = useCallback(
    (fieldName: string, value: string) => {
      setData((prev) => ({ ...prev, [fieldName]: value }));

      // Clear error when user starts typing
      if (errors[fieldName]) {
        setErrors((prev) => {
          const newErrors = { ...prev };
          delete newErrors[fieldName];
          return newErrors;
        });
      }
    },
    [errors],
  );

  const validateForm = useCallback(() => {
    const validation = InputValidator.validateAndSanitize(data, schema, fieldTypes);

    let isValid = validation.isValid;
    const fieldErrors = { ...validation.errors };

    for (const [field, type] of Object.entries(fieldTypes)) {
      if (type === 'number') {
        const raw = validation.sanitizedData[field];
        const num = parseFloat(raw);
        if (isNaN(num) || num < 0) {
          isValid = false;
          fieldErrors[field] = 'Value must be a non-negative number';
        }
      }
    }

    if (!isValid) {
      setErrors(fieldErrors);
      toast.error('Please fix the validation errors');
      return false;
    }

    setErrors({});
    return true;
  }, [data, schema, fieldTypes]);

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      if (e) {
        e.preventDefault();
      }

      if (!validateForm()) {
        return;
      }

      setIsSubmitting(true);

      const validation = InputValidator.validateAndSanitize(data, schema, fieldTypes);
      const sanitizedData: Record<string, string> = validation.sanitizedData;

      for (const [field, type] of Object.entries(fieldTypes)) {
        if (type === 'number') {
          const num = parseFloat(sanitizedData[field]);
          if (isNaN(num) || num < 0) {
            setErrors((prev) => ({
              ...prev,
              [field]: 'Value must be a non-negative number',
            }));
            toast.error('Please fix the validation errors');
            setIsSubmitting(false);
            return;
          }
          sanitizedData[field] = String(num);
        }
      }

      try {
        if (onSubmit) {
          await onSubmit(sanitizedData);
        }
      } catch (error: unknown) {
        let status: number | undefined;
        let message = '';

        if (error instanceof Response) {
          status = error.status;
          try {
            message = await error.text();
          } catch {
            // ignore
          }
        } else if (error && typeof error === 'object') {
          const err = error as { status?: number; message?: string };
          status = err.status;
          message = err.message || '';
        }

        if (status === 403 && message.includes('Invalid CSRF token')) {
          toast.error('Invalid CSRF token. Please refresh the page or ensure cookies are enabled.');
          try {
            await supabase.functions.invoke('csrf-token');
            if (onSubmit) {
              await onSubmit(sanitizedData);
              return;
            }
          } catch (retryError) {
            console.error('Retry submission error:', retryError);
          }
        }

        console.error('Form submission error:', error);
        toast.error('An error occurred while submitting the form');
      } finally {
        setIsSubmitting(false);
      }
    },
    [data, schema, onSubmit, validateForm, fieldTypes],
  );

  const reset = useCallback((nextData?: Record<string, string>) => {
    const targetData = nextData ?? initialDataRef.current ?? {};
    setData({ ...targetData });
    setErrors({});
    setIsSubmitting(false);
  }, []);

  return {
    data,
    errors,
    isSubmitting,
    updateField,
    handleSubmit,
    validateForm,
    reset,
    hasErrors: Object.keys(errors).length > 0,
  };
};
