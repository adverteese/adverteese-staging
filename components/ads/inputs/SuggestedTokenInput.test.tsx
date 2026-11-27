import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { formatTokens, sanitizeToken, tokenizeValue } from './tokenHelpers';
import { SuggestedTokenInput } from './SuggestedTokenInput';

beforeAll(() => {
  if (typeof window !== 'undefined' && !('ResizeObserver' in window)) {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    window.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
  }

  if (typeof window !== 'undefined' && !('scrollIntoView' in window.HTMLElement.prototype)) {
    window.HTMLElement.prototype.scrollIntoView = function scrollIntoViewStub() {};
  }
});

afterEach(() => {
  cleanup();
});

describe('tokenHelpers', () => {
  it('sanitizes tokens by removing angle brackets and trimming whitespace', () => {
    expect(sanitizeToken('  <script>alert(1)</script>  ')).toBe('scriptalert(1)/script');
    expect(sanitizeToken('   Lagos   ,   Nigeria ')).toBe('Lagos , Nigeria');
  });

  it('tokenizes legacy comma-separated values into clean tokens', () => {
    const tokens = tokenizeValue('United States, Canada, ,  Nigeria  , ');
    expect(tokens).toEqual(['United States', 'Canada', 'Nigeria']);
  });

  it('preserves tokens that contain commas', () => {
    const tokens = tokenizeValue(' ["California, United States", "Lagos, Nigeria"] ');
    expect(tokens).toEqual(['California, United States', 'Lagos, Nigeria']);
  });

  it('tokenizes CSV values with quoted commas and escaped quotes', () => {
    const tokens = tokenizeValue('"California, United States","He said ""Hello"""');
    expect(tokens).toEqual(['California, United States', 'He said "Hello"']);
  });

  it('tokenizes values that include Windows-style newlines and whitespace after closing quotes', () => {
    const tokens = tokenizeValue('"Ontario" \r\n "Quebec" , "Newfoundland and Labrador"');
    expect(tokens).toEqual(['Ontario', 'Quebec', 'Newfoundland and Labrador']);
  });

  it('treats unterminated quoted segments as literal content without throwing', () => {
    const tokens = tokenizeValue('"Incomplete quote, Value""');
    expect(tokens).toEqual(['Incomplete quote, Value"']);
  });

  it('round-trips tokens with commas and quotes when formatting and tokenizing', () => {
    const original = ['California, United States', 'He said "Hello"'];
    const formatted = formatTokens(original);
    expect(formatted).toBe('"California, United States","He said ""Hello"""');
    expect(tokenizeValue(formatted)).toEqual(original);
  });

  it('formats tokens into a stable CSV string', () => {
    const formatted = formatTokens([' United States ', 'Canada', '']);
    expect(formatted).toBe('United States,Canada');
  });

  it('normalizes newline characters before formatting tokens', () => {
    const formatted = formatTokens(['Line one\nLine two']);
    expect(formatted).toBe('Line one Line two');
  });

  it('returns an empty string when no tokens remain', () => {
    expect(formatTokens(['', '   '])).toBe('');
    expect(formatTokens([])).toBe('');
  });

  it('handles tokens containing excessive whitespace and HTML-like input safely', () => {
    const tokens = tokenizeValue('  <b>Bold</b>   ,  Remote   work  ,  ');
    expect(tokens).toEqual(['bBold/b', 'Remote work']);
    expect(formatTokens(tokens)).toBe('bBold/b,Remote work');
  });

  it('throws descriptive errors when provided non-string inputs', () => {
    expect(() => tokenizeValue(42 as unknown as string)).toThrowError(TypeError);
    expect(() => formatTokens(['Valid', 42 as unknown as string])).toThrowError(TypeError);
  });
});

describe('SuggestedTokenInput', () => {
  it('rehydrates persisted comma-containing values without duplication', () => {
    const persisted = '"California, United States","Lagos, Nigeria"';
    const values = tokenizeValue(persisted);
    const handleChange = vi.fn();

    render(
      <SuggestedTokenInput
        values={values}
        onChange={handleChange}
        suggestions={[]}
        placeholder="Add locations"
      />,
    );

    expect(screen.getAllByText('California, United States').length).toBe(1);
    expect(screen.getAllByText('Lagos, Nigeria').length).toBe(1);
  });

  it('accepts custom tokens and persists the sanitised value', () => {
    const handleChange = vi.fn();

    render(
      <SuggestedTokenInput
        values={[]}
        onChange={handleChange}
        suggestions={[{ value: 'United States' }]}
        placeholder="Add custom location"
      />,
    );

    const triggerInput = screen.getByPlaceholderText('Add custom location');

    fireEvent.change(triggerInput, { target: { value: '  New Avalon  ' } });
    fireEvent.keyDown(triggerInput, { key: 'Enter', code: 'Enter' });

    expect(handleChange).toHaveBeenCalledWith(['New Avalon']);

    cleanup();
  });

  it('surfaces an explicit add button for custom entries when no suggestion matches', async () => {
    const handleChange = vi.fn();

    render(
      <SuggestedTokenInput
        values={[]}
        onChange={handleChange}
        suggestions={[{ value: 'United States' }]}
        placeholder="Add another location"
      />,
    );

    const triggerInput = screen.getByPlaceholderText('Add another location');

    fireEvent.focus(triggerInput);
    fireEvent.change(triggerInput, { target: { value: '  Atlantis  ' } });

    const addButton = await screen.findByRole('button', { name: 'Add "Atlantis"' });

    fireEvent.click(addButton);

    expect(handleChange).toHaveBeenCalledWith(['Atlantis']);
  });

  it('keeps the suggestion popover open when focus moves inside it', async () => {
    const handleChange = vi.fn();

    render(
      <SuggestedTokenInput
        values={[]}
        onChange={handleChange}
        suggestions={[{ value: 'Alpha' }, { value: 'Beta' }]}
        placeholder="Add locations"
      />,
    );

    const triggerInput = screen.getByPlaceholderText('Add locations');
    fireEvent.focus(triggerInput);

    const commandInput = await screen.findByPlaceholderText('Search...');

    vi.useFakeTimers();

    try {
      fireEvent.focus(commandInput);
      fireEvent.blur(triggerInput, { relatedTarget: commandInput });

      act(() => {
        vi.runAllTimers();
      });

      expect(screen.queryByPlaceholderText('Search...')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
