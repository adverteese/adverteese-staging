/**
 * How it works: Renders a tokenised multi-select input with searchable suggestions
 * backed by the command palette primitives. Entries are sanitised, deduplicated,
 * and persisted via the parent `onChange` callback as a list of strings.
 * How to run: Import the component and render it within a React tree. Provide
 * controlled `values` and `onChange` props; suggestions appear as the user types.
 * Assumptions: Suggestions are trusted strings; parent consumers persist the
 * returned values safely. Works in browsers with modern flexbox support.
 * Limits: Designed for small-to-medium suggestion lists (<200). Does not support
 * keyboard navigation beyond the default command list behaviour yet.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';
import { sanitizeToken } from './tokenHelpers';

export interface TokenSuggestion {
  value: string;
  label?: string;
  description?: string;
}

interface SuggestedTokenInputProps {
  values: string[];
  onChange: (next: string[]) => void;
  suggestions: TokenSuggestion[];
  placeholder?: string;
  allowCustom?: boolean;
  emptyMessage?: string;
  ariaLabel?: string;
  invalidCustomMessage?: string;
  className?: string;
}

export const SuggestedTokenInput = ({
  values,
  onChange,
  suggestions,
  placeholder = 'Start typing...',
  allowCustom = true,
  emptyMessage = 'No matches found.',
  ariaLabel,
  invalidCustomMessage,
  className,
}: SuggestedTokenInputProps) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popoverContentRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const normalise = useCallback((value: string) => sanitizeToken(value).toLocaleLowerCase('en-US'), []);

  const cancelPendingClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const closeIfFocusOutside = useCallback(() => {
    if (typeof document === 'undefined') {
      setOpen(false);
      return;
    }

    const active = document.activeElement as HTMLElement | null;
    if (active && (active === inputRef.current || popoverContentRef.current?.contains(active))) {
      return;
    }

    setOpen(false);
  }, []);

  const scheduleCloseCheck = useCallback(() => {
    cancelPendingClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closeIfFocusOutside();
    }, 100);
  }, [cancelPendingClose, closeIfFocusOutside]);

  useEffect(() => () => cancelPendingClose(), [cancelPendingClose]);

  const preparedSuggestions = useMemo(() => {
    const seen = new Set<string>();
    return suggestions
      .map((item) => ({
        value: sanitizeToken(item.value),
        label: item.label ? sanitizeToken(item.label) : sanitizeToken(item.value),
        description: item.description ? sanitizeToken(item.description) : undefined,
      }))
      .filter((item) => {
        if (!item.value) return false;
        const key = normalise(item.value);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [suggestions, normalise]);

  const selectedSet = useMemo(() => new Set(values.map((value) => normalise(value))), [values, normalise]);

  const filteredSuggestions = useMemo(() => {
    const normalisedQuery = normalise(query);
    return preparedSuggestions
      .filter((item) => !selectedSet.has(normalise(item.value)))
      .filter((item) =>
        !normalisedQuery
          ? true
          : item.label.toLocaleLowerCase('en-US').includes(normalisedQuery) ||
            item.value.toLocaleLowerCase('en-US').includes(normalisedQuery),
      )
      .slice(0, 20);
  }, [preparedSuggestions, selectedSet, normalise, query]);

  const sanitizedQuery = useMemo(() => sanitizeToken(query), [query]);
  const normalisedSanitizedQuery = useMemo(
    () => (sanitizedQuery ? normalise(sanitizedQuery) : ''),
    [normalise, sanitizedQuery],
  );

  const hasMatchingSuggestion = useMemo(
    () =>
      !!sanitizedQuery &&
      preparedSuggestions.some(
        (item) =>
          normalise(item.value) === normalisedSanitizedQuery ||
          (!!item.label && normalise(item.label) === normalisedSanitizedQuery),
      ),
    [normalise, normalisedSanitizedQuery, preparedSuggestions, sanitizedQuery],
  );

  const canAddCustomToken =
    allowCustom &&
    !!sanitizedQuery &&
    !hasMatchingSuggestion &&
    !selectedSet.has(normalisedSanitizedQuery);

  const commitValues = useCallback(
    (next: string[]) => {
      const sanitized = next.map((entry) => sanitizeToken(entry)).filter(Boolean);
      onChange(sanitized);
    },
    [onChange],
  );

  const handleAdd = useCallback(
    (raw: string) => {
      const sanitized = sanitizeToken(raw);
      if (!sanitized) return;

      const suggestionMatch = preparedSuggestions.find(
        (item) => normalise(item.value) === normalise(sanitized) || normalise(item.label) === normalise(sanitized),
      );

      if (!allowCustom && !suggestionMatch) {
        setFeedback(invalidCustomMessage || 'Select one of the approved options.');
        setOpen(true);
        return;
      }

      const finalValue = suggestionMatch ? suggestionMatch.value : sanitized;
      if (selectedSet.has(normalise(finalValue))) {
        setQuery('');
        setFeedback(null);
        return;
      }

      commitValues([...values, finalValue]);
      setQuery('');
      setOpen(false);
      setFeedback(null);
      inputRef.current?.focus();
    },
    [allowCustom, commitValues, normalise, preparedSuggestions, selectedSet, values, invalidCustomMessage],
  );

  const handleRemove = useCallback(
    (value: string) => {
      const next = values.filter((existing) => normalise(existing) !== normalise(value));
      commitValues(next);
      setFeedback(null);
      inputRef.current?.focus();
    },
    [commitValues, normalise, values],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter' || event.key === ',' || event.key === 'Tab') {
        if (query) {
          event.preventDefault();
          const candidate = filteredSuggestions[0]?.value ?? query;
          handleAdd(candidate);
        }
      } else if (event.key === 'Backspace' && !query && values.length) {
        event.preventDefault();
        handleRemove(values[values.length - 1]);
      }
    },
    [filteredSuggestions, handleAdd, handleRemove, query, values],
  );

  const displayTokens = useMemo(
    () =>
      values.map((value) => {
        const suggestion = preparedSuggestions.find((item) => normalise(item.value) === normalise(value));
        return {
          value,
          label: suggestion?.label || sanitizeToken(value),
        };
      }),
    [normalise, preparedSuggestions, values],
  );

  return (
    <div className={cn('space-y-2', className)}>
      <Popover open={open} onOpenChange={setOpen} modal={false}>
        <PopoverTrigger asChild>
          <div
            role="group"
            aria-label={ariaLabel}
            className="flex min-h-[3.25rem] w-full cursor-text flex-wrap items-center gap-2 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-within:border-primary focus-within:ring-1 focus-within:ring-primary"
            onClick={() => inputRef.current?.focus()}
          >
            {displayTokens.map((token) => (
              <Badge
                key={token.value}
                variant="secondary"
                className="flex items-center gap-1 rounded-full px-2 py-1"
              >
                <span className="max-w-[12rem] truncate" title={token.label}>
                  {token.label}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 rounded-full p-0 text-muted-foreground hover:text-foreground"
                  aria-label={`Remove ${token.label}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleRemove(token.value);
                  }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </Badge>
            ))}
            <Input
              ref={inputRef}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setFeedback(null);
                cancelPendingClose();
              }}
              onFocus={() => {
                cancelPendingClose();
                setOpen(true);
                setFeedback(null);
              }}
              onBlur={() => {
                scheduleCloseCheck();
              }}
              onKeyDown={handleKeyDown}
              placeholder={displayTokens.length ? undefined : placeholder}
              className="h-auto min-w-[8rem] flex-1 border-none bg-transparent p-0 text-sm shadow-none focus-visible:ring-0 placeholder:text-muted-foreground"
              aria-label={ariaLabel}
            />
          </div>
        </PopoverTrigger>
        <PopoverContent
          ref={popoverContentRef}
          className="w-[var(--radix-popover-trigger-width)] p-0"
          align="start"
          onFocusCapture={cancelPendingClose}
          onPointerDownCapture={cancelPendingClose}
        >
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search..."
              value={query}
              onValueChange={(value) => {
                setQuery(value);
                setFeedback(null);
                cancelPendingClose();
              }}
            />
            <CommandList>
              <CommandEmpty>{emptyMessage}</CommandEmpty>
              <CommandGroup>
                {filteredSuggestions.map((suggestion) => (
                  <CommandItem
                    key={suggestion.value}
                    value={suggestion.value}
                    onSelect={(currentValue) => {
                      handleAdd(currentValue);
                    }}
                  >
                    <div className="flex flex-col">
                      <span>{suggestion.label}</span>
                      {suggestion.description ? (
                        <span className="text-xs text-muted-foreground">{suggestion.description}</span>
                      ) : null}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
              {canAddCustomToken ? (
                <div className="border-t border-border p-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full justify-start"
                    onClick={() => {
                      handleAdd(sanitizedQuery);
                    }}
                    data-testid="add-custom-token-button"
                  >
                    {`Add "${sanitizedQuery}"`}
                  </Button>
                </div>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {feedback ? (
        <p className="text-xs text-destructive" role="alert">
          {feedback}
        </p>
      ) : null}
    </div>
  );
};

export default SuggestedTokenInput;
