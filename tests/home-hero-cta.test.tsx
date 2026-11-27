/**
 * How it works: Verifies the home hero CTA remains accessible by asserting the decorative globe wrapper
 * uses pointer-events guards and that the primary link renders with the expected destination for guests.
 * How to run: Execute `npm test -- home-hero-cta` or `npm test` from the repository root; Vitest with jsdom
 * handles the React rendering environment.
 * Assumptions: The hero CTA text defaults to "Start Creating" when unauthenticated, and module mocks for
 * complex visuals are acceptable for DOM-focused assertions.
 * Limits: Does not simulate real pointer events or render the actual globe WebGL canvas; ensures markup only.
 */
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, beforeEach, vi } from 'vitest';

import Index from '@/pages/Index';

const orderMock = vi.fn();
const eqMock = vi.fn();
const selectMock = vi.fn();
const fromMock = vi.fn();

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: null }),
}));

vi.mock('@/components/ui/navigation', () => ({
  __esModule: true,
  default: () => <nav data-testid="mock-navigation" />,
}));

vi.mock('@/components/ui/footer', () => ({
  __esModule: true,
  default: () => <footer data-testid="mock-footer" />,
}));

vi.mock('@/components/magicui/globe', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-earth" />,
}));

vi.mock('@/components/magicui/text-reveal', () => ({
  __esModule: true,
  TextReveal: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));

vi.mock('@/components/magicui/beam', () => ({
  __esModule: true,
  AnimatedBeamMultipleOutputDemo: () => <div data-testid="mock-beam" />,
}));

vi.mock('@/components/magicui/meteors', () => ({
  __esModule: true,
  Meteors: () => <div data-testid="mock-meteors" />,
}));

vi.mock('@/components/ui/card', () => ({
  __esModule: true,
  Card: ({ children }: { children: React.ReactNode }) => <div data-testid="mock-card">{children}</div>,
}));

vi.mock('@/components/ui/tooltip', () => ({
  __esModule: true,
  Tooltip: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('lucide-react', () => ({
  __esModule: true,
  Zap: () => <svg data-icon="zap" />,
  Target: () => <svg data-icon="target" />,
  BarChart3: () => <svg data-icon="bar" />,
  Sparkles: () => <svg data-icon="sparkles" />,
  Rocket: () => <svg data-icon="rocket" />,
  ArrowRight: () => <svg data-icon="arrow-right" />,
  Play: () => <svg data-icon="play" />,
  ChevronRight: () => <svg data-icon="chevron-right" />,
}));

describe('Home hero CTA accessibility', () => {
  beforeEach(() => {
    orderMock.mockReset();
    eqMock.mockReset();
    selectMock.mockReset();
    fromMock.mockReset();

    orderMock.mockResolvedValue({ data: [], error: null });
    eqMock.mockReturnValue({ order: orderMock });
    selectMock.mockReturnValue({ eq: eqMock });
    fromMock.mockReturnValue({ select: selectMock });
  });

  it('renders a tappable CTA link and defensive pointer-event styling', () => {
    render(
      <MemoryRouter>
        <Index />
      </MemoryRouter>,
    );

    const ctaLink = screen.getByRole('link', { name: /start creating/i });
    expect(ctaLink).toBeInTheDocument();
    expect(ctaLink).toHaveAttribute('href', '/auth');

    const earthWrapper = screen.getByTestId('hero-earth-wrapper');
    expect(earthWrapper.className).toContain('pointer-events-none');
    expect(earthWrapper.className).toContain('md:pointer-events-auto');
  });
});
