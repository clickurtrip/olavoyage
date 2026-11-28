// Display currency. Prices come in the booking currency (AED); the switcher converts for display only,
// using the Exchange Rate table in ClickUrTrip (endpoint `rates`). The charge stays in AED.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Money, Rates } from '@shared/types';
import { api } from './api';

export const CURRENCIES: { code: string; label: string }[] = [
  { code: 'USD', label: 'US dollar' },
  { code: 'AED', label: 'UAE dirham' },
  { code: 'EUR', label: 'Euro' },
  { code: 'GBP', label: 'British pound' },
  { code: 'INR', label: 'Indian rupee' },
  { code: 'KES', label: 'Kenyan shilling' },
  { code: 'SAR', label: 'Saudi riyal' },
];
const KEY = 'ov_currency';
const NO_DECIMALS = new Set(['INR', 'KES']);

/** Visitors' likely currency from the browser's region, used once until they pick one. */
function guess(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved && CURRENCIES.some((c) => c.code === saved)) return saved;
  } catch {
    /* private mode */
  }
  const lang = (navigator.languages?.[0] ?? navigator.language ?? '').toUpperCase();
  const region = lang.split('-')[1] ?? '';
  const map: Record<string, string> = { AE: 'AED', GB: 'GBP', IN: 'INR', KE: 'KES', SA: 'SAR', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', IE: 'EUR' };
  return map[region] ?? 'USD';
}

type Ctx = { code: string; setCode: (c: string) => void; rates: Rates | null; fmt: (m: Money | number, opts?: { from?: string; exact?: boolean }) => string };
const CurrencyCtx = createContext<Ctx | null>(null);

export const formatIn = (amount: number, currency: string, exact = false) =>
  new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    currencyDisplay: currency === 'AED' || currency === 'KES' || currency === 'SAR' ? 'code' : 'symbol',
    maximumFractionDigits: NO_DECIMALS.has(currency) || !exact ? 0 : 2,
    minimumFractionDigits: NO_DECIMALS.has(currency) || !exact || Number.isInteger(amount) ? 0 : 2,
  })
    .format(amount)
    .replace(/^([A-Z]{3})\s?/, '$1 ');

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [code, setCodeState] = useState('USD');
  const [rates, setRates] = useState<Rates | null>(null);
  useEffect(() => {
    setCodeState(guess());
    api.rates().then(setRates, () => setRates(null));
  }, []);
  const value = useMemo<Ctx>(() => {
    const setCode = (c: string) => {
      setCodeState(c);
      try {
        localStorage.setItem(KEY, c);
      } catch {
        /* ignore */
      }
    };
    const fmt: Ctx['fmt'] = (m, opts = {}) => {
      const amount = typeof m === 'number' ? m : m.amount;
      const from = typeof m === 'number' ? (opts.from ?? 'AED') : m.currency;
      if (!rates || code === from) return formatIn(amount, from, opts.exact);
      const toBase = from === rates.base ? 1 : 1 / (rates.rates[from] ?? 1);
      const rate = rates.rates[code];
      if (!rate) return formatIn(amount, from, opts.exact);
      return formatIn(amount * toBase * rate, code, opts.exact);
    };
    return { code, setCode, rates, fmt };
  }, [code, rates]);
  return <CurrencyCtx.Provider value={value}>{children}</CurrencyCtx.Provider>;
}

export function useCurrency() {
  const c = useContext(CurrencyCtx);
  if (!c) throw new Error('useCurrency outside CurrencyProvider');
  return c;
}
