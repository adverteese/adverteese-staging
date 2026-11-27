// @ts-nocheck
/**
 * How it works: Wraps the form + selection state for the media template composer,
 * validating inputs via zod and exposing memoized helpers for previews.
 * How to run: Import the hook inside the Media Templates page component.
 * Assumptions: Form interactions remain client-side; persistence is deferred.
 * Limits: Validation only covers current UI fields; extend when new fields are added.
 */
import { useCallback, useMemo, useReducer } from 'react';
import { z } from 'zod';
import { toast } from 'sonner';
import logger from '@/lib/logger';
import type {
  MediaTemplateInput,
  MediaTemplateSelectionState,
  TemplateTelemetry,
  MediaTemplatePersistableState,
  MediaTemplateDefinition,
  MediaTemplateFormat,
  BackgroundFit,
  BackgroundPosition,
} from './types';
import { IMAGE_TEMPLATE_IDS, getTemplateById, getDefaultTemplateForFormat } from './templateRegistry';

const formSchema = z.object({
  adName: z.string().refine((value) => value.trim().length > 0, 'Ad name is required.'),
  primaryText: z.string().optional().default(''),
  ctaText: z.string().optional().default(''),
  brandColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}){1,2}$/u, 'Brand color must be a valid hex color.'),
  backgroundImageDataUrl: z.string().url().nullable().optional(),
  logoDataUrl: z.string().url().nullable().optional(),
  textColor: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}){1,2}$/u, 'Text color must be a valid hex color.')
    .optional(),
  backgroundFit: z.enum(['cover', 'contain'] satisfies BackgroundFit[]).optional(),
  backgroundPosition: z
    .enum(['center', 'top', 'bottom', 'left', 'right'] satisfies BackgroundPosition[])
    .optional(),
});

type TelemetryAction =
  | { type: 'log'; payload: TemplateTelemetry }
  | { type: 'reset'; payload: undefined };

const telemetryReducer = (state: TemplateTelemetry[], action: TelemetryAction) => {
  switch (action.type) {
    case 'log':
      return [...state.slice(-50), action.payload];
    case 'reset':
      return [];
    default:
      return state;
  }
};

const DEFAULT_INPUTS: MediaTemplateInput = {
  adName: '',
  primaryText: '',
  ctaText: '',
  brandColor: '#1d4ed8',
  backgroundImageDataUrl: null,
  logoDataUrl: null,
  textColor: '#ffffff',
  backgroundFit: 'cover',
  backgroundPosition: 'center',
};

const DEFAULT_SELECTION: MediaTemplateSelectionState = {
  activeImageTemplateId: IMAGE_TEMPLATE_IDS[0],
  activeImageFormat: 'square-image',
};

export const useMediaTemplateState = () => {
  const [telemetry, dispatchTelemetry] = useReducer(telemetryReducer, []);

  const [inputs, setInputs] = useReducer(
    (state: MediaTemplateInput, partial: Partial<MediaTemplateInput>) => ({
      ...state,
      ...partial,
    }),
    DEFAULT_INPUTS,
  );

  const [selection, setSelection] = useReducer(
    (state: MediaTemplateSelectionState, partial: Partial<MediaTemplateSelectionState>) => ({
      ...state,
      ...partial,
    }),
    DEFAULT_SELECTION,
  );

  const validate = useCallback(
    (draft: Partial<MediaTemplateInput>) => {
      const parsed = formSchema.safeParse({ ...inputs, ...draft });
      if (!parsed.success) {
        parsed.error.issues.forEach((issue) => {
          toast.error(issue.message);
          logger.warn('Media template validation error', issue);
        });
        return null;
      }
      return parsed.data;
    },
    [inputs],
  );

  const updateInputs = useCallback(
    (draft: Partial<MediaTemplateInput>) => {
      const validated = validate(draft);
      if (!validated) {
        return;
      }
      setInputs(validated);
    },
    [validate],
  );

  const logTelemetry = useCallback((entry: TemplateTelemetry) => {
    logger.info('Media template telemetry', entry);
    dispatchTelemetry({ type: 'log', payload: entry });
  }, []);

  const resetAll = useCallback(() => {
    setInputs(DEFAULT_INPUTS);
    setSelection(DEFAULT_SELECTION);
    dispatchTelemetry({ type: 'reset', payload: undefined });
    logTelemetry({
      templateId: selection.activeImageTemplateId,
      interaction: 'reset',
      timestamp: Date.now(),
    });
  }, [logTelemetry, selection.activeImageTemplateId]);

  const persistableState = useMemo<MediaTemplatePersistableState[]>(() => {
    const imageTemplate = getTemplateById(selection.activeImageTemplateId);
    const states: MediaTemplatePersistableState[] = [];
    if (imageTemplate) {
      states.push({
        templateId: imageTemplate.id,
        format: imageTemplate.format,
        inputs,
      });
    }
    return states;
  }, [inputs, selection.activeImageTemplateId]);

  const setTemplate = useCallback(
    (template: MediaTemplateDefinition) => {
      setSelection({
        activeImageTemplateId: template.id,
        activeImageFormat: template.format,
      });
      logTelemetry({
        templateId: template.id,
        interaction: 'selected',
        timestamp: Date.now(),
      });
    },
    [logTelemetry],
  );

  return {
    inputs,
    selection,
    updateInputs,
    setTemplate,
    resetAll,
    telemetry,
    logTelemetry,
    persistableState,
    setImageFormat: (format: MediaTemplateFormat) => {
      const next = getDefaultTemplateForFormat(format);
      if (next) {
        setSelection({
          activeImageFormat: format,
          activeImageTemplateId: next.id,
        });
      } else {
        setSelection({ activeImageFormat: format });
      }
    },
  };
};
