import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  convertWithRate,
  CurrencyRateNotFoundError,
  formatCurrency,
} from '@/utils/currencyMath';
import { useAuth } from '@/hooks/useAuth';

interface CurrencyRate {
  from_currency: string;
  to_currency: string;
  rate: number;
  updated_at: string;
}

export const useCurrencyConverter = () => {
  const [rates, setRates] = useState<CurrencyRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const { session } = useAuth();

  const fetchRates = useCallback(async () => {
    if (!session?.access_token) {
      return;
    }
    setLoading(true);
    try {
      const { data, error: fetchError } = await supabase
        .from('currency_rates')
        .select('*')
        .order('updated_at', { ascending: false });

      if (fetchError) throw fetchError;

      if (data) {
        setRates(data);
        setLastUpdated(data[0]?.updated_at || null);
        localStorage.setItem('currency-rates', JSON.stringify(data));
        setError(null);
      }
    } catch (err) {
      console.error('Error fetching currency rates:', err);
      setError('Failed to fetch currency rates');
      toast.error('Failed to fetch currency rates');
      try {
        const stored = localStorage.getItem('currency-rates');
        if (stored) {
          const parsed: CurrencyRate[] = JSON.parse(stored);
          setRates(parsed);
          setLastUpdated(parsed[0]?.updated_at || null);
        }
      } catch (storageError) {
        console.error('Error loading currency rates from localStorage:', storageError);
      }
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    if (!session?.access_token) return;

    fetchRates();

    const channel = supabase
      .channel(`currency-rates-changes-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'currency_rates',
        },
        () => {
          fetchRates();
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.access_token, fetchRates]);

  const convertCurrency = (amount: number, fromCurrency: string, toCurrency: string): number => {
    if (fromCurrency === toCurrency) {
      return convertWithRate(amount, 1, toCurrency);
    }

    const rate = rates.find(
      (r) => r.from_currency === fromCurrency && r.to_currency === toCurrency,
    );

    if (!rate) {
      throw new CurrencyRateNotFoundError(fromCurrency, toCurrency);
    }

    return convertWithRate(amount, rate.rate, toCurrency);
  };

  const getRate = (fromCurrency: string, toCurrency: string): number | null => {
    const rate = rates.find(
      (r) => r.from_currency === fromCurrency && r.to_currency === toCurrency,
    );
    return rate?.rate || null;
  };

  const updateRates = async (
    newRates: {
      from_currency: string;
      to_currency: string;
      rate: number;
    }[],
  ) => {
    if (!session?.access_token) {
      throw new Error('Not authenticated');
    }
    try {
      const { error } = await supabase.from('currency_rates').upsert(newRates, {
        onConflict: 'from_currency,to_currency',
      });

      if (error) throw error;

      await fetchRates();
    } catch (error) {
      console.error('Error updating currency rates:', error);
      throw error;
    }
  };

  return {
    rates,
    loading,
    error,
    lastUpdated,
    convertCurrency,
    getRate,
    formatCurrency,
    updateRates,
    refreshRates: () => {
      if (!session?.access_token) return Promise.resolve();
      setError(null);
      return fetchRates();
    },
  };
};

export { convertWithRate, formatCurrency, CurrencyRateNotFoundError };
