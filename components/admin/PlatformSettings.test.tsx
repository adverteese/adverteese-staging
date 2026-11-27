import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({ select: () => Promise.resolve({ data: [], error: null }) }),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock('@/components/ui/tabs', async () => {
  const React = await import('react');
  const TabsContext = React.createContext({ value: '', setValue: () => {} });
  interface TabsProps {
    defaultValue: string;
    value?: string;
    onValueChange?: (value: string) => void;
    children: React.ReactNode;
  }

  const Tabs = ({ defaultValue, value: valueProp, onValueChange, children }: TabsProps) => {
    const [internalValue, setInternalValue] = React.useState(defaultValue);
    const value = valueProp ?? internalValue;
    const setValue = onValueChange ?? setInternalValue;
    return <TabsContext.Provider value={{ value, setValue }}>{children}</TabsContext.Provider>;
  };

  const TabsList: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div role="tablist">{children}</div>
  );

  const TabsTrigger: React.FC<{ value: string; children: React.ReactNode }> = ({
    value,
    children,
  }) => {
    const { value: active, setValue } = React.useContext(TabsContext);
    return (
      <button
        role="tab"
        value={value}
        data-state={active === value ? 'active' : 'inactive'}
        onClick={() => setValue(value)}
      >
        {children}
      </button>
    );
  };

  const TabsContent: React.FC<{ value: string; children: React.ReactNode }> = ({
    value,
    children,
  }) => {
    const { value: active } = React.useContext(TabsContext);
    return active === value ? <div>{children}</div> : null;
  };

  return { Tabs, TabsList, TabsTrigger, TabsContent };
});

import { PlatformSettings } from './PlatformSettings';

describe('PlatformSettings', () => {
  it('shows configuration content when clicking Configure for a platform', async () => {
    render(<PlatformSettings />);

    const buttons = await screen.findAllByRole('button', {
      name: /configure/i,
    });
    expect(screen.queryByLabelText('Daily Budget Limit ($)')).toBeNull();
    fireEvent.click(buttons[0]);
    expect(await screen.findByLabelText('Daily Budget Limit ($)')).toBeDefined();
  });

  it('keeps all tabs accessible on mobile layouts', async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 375,
    });
    render(<PlatformSettings />);

    const [youtubeTab] = await screen.findAllByRole('tab', {
      name: /YouTube Ads/i,
    });
    fireEvent.click(youtubeTab);
    expect(await screen.findByLabelText('Daily Budget Limit ($)')).toBeDefined();
  });

  it('keeps all tabs accessible on desktop layouts', async () => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 1024,
    });
    render(<PlatformSettings />);

    const [youtubeTab] = await screen.findAllByRole('tab', {
      name: /YouTube Ads/i,
    });
    fireEvent.click(youtubeTab);
    expect(await screen.findByLabelText('Daily Budget Limit ($)')).toBeDefined();
  });
});
