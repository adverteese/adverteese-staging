import * as React from 'react';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
}));

import { ChartStyle, ChartContainer, type ChartConfig } from './chart';

describe('ChartStyle color validation', () => {
  it('ignores invalid colors', () => {
    const config: ChartConfig = {
      valid: { color: '#ff0000' },
      invalid: { color: 'javascript:alert(1)' },
    };
    const { container } = render(<ChartStyle id="test" config={config} />);
    const style = container.querySelector('style');
    expect(style?.innerHTML).toContain('--color-valid: #ff0000;');
    expect(style?.innerHTML).not.toContain('--color-invalid');
    expect(style?.innerHTML).not.toContain('javascript:alert(1)');
  });

  it('renders nothing when all colors are invalid', () => {
    const config: ChartConfig = {
      bad: { color: 'not-a-color' },
    };
    const { container } = render(<ChartStyle id="test" config={config} />);
    expect(container.querySelector('style')).toBeNull();
  });
});

describe('ChartContainer id handling', () => {
  it('sanitizes provided id', () => {
    const { container } = render(
      <ChartContainer id="custom:id test" config={{}}>
        <div />
      </ChartContainer>,
    );
    const el = container.querySelector('[data-chart]');
    expect(el?.getAttribute('data-chart')).toBe('chart-customidtest');
  });

  it('generates safe id when none is provided', () => {
    const { container } = render(
      <ChartContainer config={{}}>
        <div />
      </ChartContainer>,
    );
    const el = container.querySelector('[data-chart]');
    const attr = el?.getAttribute('data-chart') ?? '';
    expect(attr.startsWith('chart-')).toBe(true);
    expect(attr).not.toMatch(/:/);
  });
});
