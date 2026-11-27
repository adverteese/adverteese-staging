import type {
  ButtonHTMLAttributes,
  LabelHTMLAttributes,
  TextareaHTMLAttributes,
  HTMLAttributes,
  ReactNode,
} from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const supabaseMocks = vi.hoisted(() => {
  const invoke = vi.fn();
  const fromInsert = vi.fn().mockResolvedValue(undefined);
  const from = vi.fn().mockReturnValue({ insert: fromInsert });
  const storageUpload = vi.fn();
  const storageGetPublicUrl = vi
    .fn()
    .mockReturnValue({ data: { publicUrl: 'https://example.com/uploaded.png' } });
  const storageFrom = vi
    .fn()
    .mockReturnValue({ upload: storageUpload, getPublicUrl: storageGetPublicUrl });
  const authGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
  const authRefreshSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
  return {
    invoke,
    from,
    fromInsert,
    storageUpload,
    storageGetPublicUrl,
    storageFrom,
    authGetSession,
    authRefreshSession,
  };
});

const useAuthMock = vi.hoisted(() => vi.fn(() => ({ user: undefined })));

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

const creativeScoreMocks = vi.hoisted(() => ({
  computeCreativeScore: vi.fn(() => ({ score: 82, breakdown: { hookStrength: 1 } })),
  calculateReadingEase: vi.fn(() => 65),
}));

const policyLintMocks = vi.hoisted(() => ({
  lintAdContent: vi.fn(() => ({ violations: [] })),
  logPolicyViolations: vi.fn().mockResolvedValue(undefined),
}));

const loggerMock = vi.hoisted(() => ({
  default: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('sonner', () => ({ toast: toastMock }));
vi.mock('@/lib/logger', () => loggerMock);
vi.mock('@/hooks/useAuth', () => ({ useAuth: useAuthMock }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    functions: { invoke: supabaseMocks.invoke },
    from: supabaseMocks.from,
    storage: { from: supabaseMocks.storageFrom },
    auth: {
      getSession: supabaseMocks.authGetSession,
      refreshSession: supabaseMocks.authRefreshSession,
    },
  },
}));
vi.mock('@/utils/creativeScore', () => ({
  computeCreativeScore: creativeScoreMocks.computeCreativeScore,
  calculateReadingEase: creativeScoreMocks.calculateReadingEase,
}));
vi.mock('@/utils/policyLint', () => ({
  lintAdContent: policyLintMocks.lintAdContent,
  logPolicyViolations: policyLintMocks.logPolicyViolations,
}));
vi.mock('lucide-react', () => ({
  Sparkles: () => null,
  AlertTriangle: () => null,
  Loader2: () => null,
  CheckCircle2: () => null,
  Circle: () => null,
  ThumbsUp: () => null,
  ThumbsDown: () => null,
  Info: () => null,
  XCircle: () => null,
  Play: () => null,
  Download: () => null,
  Send: () => null,
  Clock3: () => null,
}));
vi.mock('@/components/ui/dialog', () => {
  const Dialog = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const DialogContent = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const DialogHeader = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const DialogTitle = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const DialogDescription = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription };
});
vi.mock('@/components/ui/button', () => ({
  Button: ({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock('@/components/ui/label', () => ({
  Label: ({ children, ...props }: LabelHTMLAttributes<HTMLLabelElement>) => (
    <label {...props}>{children}</label>
  ),
}));
vi.mock('@/components/ui/textarea', () => ({
  Textarea: ({ children, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
    <textarea {...props}>{children}</textarea>
  ),
}));
vi.mock('@/components/ui/select', () => {
  interface SelectProps extends HTMLAttributes<HTMLDivElement> {
    children?: ReactNode;
  }
  const Select = ({ children }: SelectProps) => <div>{children}</div>;
  const SelectTrigger = ({ children, ...props }: SelectProps) => <div {...props}>{children}</div>;
  const SelectContent = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const SelectItem = ({ children, value }: { children?: ReactNode; value: string }) => (
    <div data-value={value}>{children}</div>
  );
  const SelectValue = ({ placeholder }: { placeholder?: string }) => <span>{placeholder}</span>;
  return { Select, SelectTrigger, SelectContent, SelectItem, SelectValue };
});

import { AIGenerateModal } from '@/components/ads/AIGenerateModal';
import { selectGeneratedImage } from '@/components/ads/selectGeneratedImage';


beforeAll(() => {
  Object.defineProperty(window.HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
});

describe('selectGeneratedImage', () => {
  it('returns the first preferred non-empty value', () => {
    const dataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA';
    const images = {
      '1:1': '',
      '4:5': dataUri,
      '16:9': 'https://example.com/fallback.png',
    };

    expect(selectGeneratedImage(images)).toBe(dataUri);
  });

  it('falls back to any non-empty value when preferred sizes are blank', () => {
    const dataUri = 'data:image/png;base64,AAAABBBB';
    const images = {
      '1:1': '   ',
      '4:5': '',
      '9:16': dataUri,
    };

    expect(selectGeneratedImage(images)).toBe(dataUri);
  });

  it('returns undefined when no usable values exist', () => {
    expect(selectGeneratedImage({ '1:1': '', '4:5': '   ' })).toBeUndefined();
    expect(selectGeneratedImage()).toBeUndefined();
  });
});

describe('AIGenerateModal', () => {
  beforeEach(() => {
    supabaseMocks.invoke.mockReset();
    supabaseMocks.from.mockClear();
    supabaseMocks.fromInsert.mockClear();
    supabaseMocks.storageUpload.mockClear();
    supabaseMocks.storageGetPublicUrl.mockClear();
    supabaseMocks.storageFrom.mockClear();
    supabaseMocks.authGetSession.mockClear();
    supabaseMocks.authRefreshSession.mockClear();
    useAuthMock.mockReturnValue({ user: undefined });
    Object.values(toastMock).forEach((fn) => fn.mockClear());
    creativeScoreMocks.computeCreativeScore.mockClear();
    creativeScoreMocks.calculateReadingEase.mockClear();
    policyLintMocks.lintAdContent.mockClear();
    policyLintMocks.logPolicyViolations.mockClear();
  });

  it('propagates base64 image when upload is skipped', async () => {
    const base64Image = 'data:image/png;base64,abc123';

    supabaseMocks.invoke.mockImplementation(async (name: string) => {
      if (name === 'generate-ai-ad') {
        return {
          data: {
            title: 'AI Title',
            description: 'AI Description',
            cta_text: 'AI CTA',
          },
          error: null,
        };
      }

      if (name === 'generate-copy-pack') {
        return {
          data: {
            rsa: { headlines: ['Headline'], descriptions: ['Description'], paths: ['path'] },
            hashtags: { core: ['#core'], niche: ['#niche'], seasonal: ['#seasonal'] },
          },
          error: null,
        };
      }

      if (name === 'enhanced-ai-generation') {
        return {
          data: {
            images: {
              '1:1': '',
              '4:5': base64Image,
            },
          },
          error: null,
        };
      }

      return { data: null, error: null };
    });

    const onGenerate = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <AIGenerateModal
        open
        onOpenChange={onOpenChange}
        onGenerate={onGenerate}
        selectedPlatforms={['facebook']}
        initialBrief="Test brief"
      />,
    );

    const [generateButton] = screen.getAllByTestId('ai-generate-modal-generate');
    const user = userEvent.setup();
    await user.click(generateButton);

    await waitFor(() => expect(supabaseMocks.invoke).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(1));

    const payload = onGenerate.mock.calls[0]?.[0];
    expect(payload?.image_url).toBe(base64Image);
    expect(payload?.images).toEqual([{ url: base64Image, ratio: '4:5', source: 'ai' }]);
  });

  it('warns when AI imagery is unavailable and omits placeholder uploads', async () => {
    supabaseMocks.invoke.mockImplementation(async (name: string) => {
      if (name === 'generate-ai-ad') {
        return {
          data: {
            title: 'AI Title',
            description: 'AI Description',
            cta_text: 'AI CTA',
          },
          error: null,
        };
      }

      if (name === 'generate-copy-pack') {
        return {
          data: {
            rsa: {
              headlines: ['Headline'],
              descriptions: ['Description'],
              paths: ['path'],
            },
            hashtags: {
              core: ['#core'],
              niche: ['#niche'],
              seasonal: ['#seasonal'],
            },
          },
          error: null,
        };
      }

      if (name === 'enhanced-ai-generation') {
        return {
          data: {
            images: {
              '1:1': {
                url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
                fallback: true,
              },
            },
            image_generation_failed: true,
          },
          error: null,
        };
      }

      return { data: null, error: null };
    });

    const onGenerate = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <AIGenerateModal
        open
        onOpenChange={onOpenChange}
        onGenerate={onGenerate}
        selectedPlatforms={['facebook']}
        initialBrief="Test brief for imagery failure"
      />,
    );

    const [generateButton] = screen.getAllByTestId('ai-generate-modal-generate');
    const user = userEvent.setup();
    await user.click(generateButton);

    await waitFor(() => expect(supabaseMocks.invoke).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(onGenerate).toHaveBeenCalledTimes(1));

    expect(toastMock.warning).toHaveBeenCalledWith(
      'AI imagery is currently unavailable. Please upload your own visuals.',
    );
    expect(supabaseMocks.storageFrom).not.toHaveBeenCalled();
    expect(supabaseMocks.storageUpload).not.toHaveBeenCalled();

    const payload = onGenerate.mock.calls[0]?.[0];
    expect(payload?.image_url).toBe('');
    expect(payload?.images).toBeUndefined();
  });
});
