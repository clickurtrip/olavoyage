// The cart lives in the browser (no Bubble calls). Prices shown here are only a preview:
// the server re-prices everything (cart_price, booking_create) before anyone pays.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartItem } from '@shared/types';
import { track } from './track';
import { api } from './api';

/** Code that came from a partner link (olavoyage.ae/?p=…), so the booking can say it came via the link. */
export const PARTNER_LINK_KEY = 'ov_partner_link';

const KEY = 'ov_cart';
const MAX_ITEMS = 12;

type Ctx = {
  items: CartItem[];
  add: (item: Omit<CartItem, 'key'>) => CartItem;
  remove: (key: string) => void;
  /** Change an item in place (e.g. its pickup area after the guest picks a hotel elsewhere). */
  update: (key: string, patch: Partial<Omit<CartItem, 'key' | 'kind'>>) => void;
  clear: () => void;
  coupon: string;
  setCoupon: (c: string) => void;
};
const CartCtx = createContext<Ctx | null>(null);

function load(): { items: CartItem[]; coupon: string } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { items?: CartItem[]; coupon?: string };
    return { items: Array.isArray(raw.items) ? raw.items : [], coupon: raw.coupon ?? '' };
  } catch {
    return { items: [], coupon: '' };
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ items: CartItem[]; coupon: string }>({ items: [], coupon: '' });
  useEffect(() => {
    setState(load());
    // A partner link fills the code box with the partner's code. The guest can still type another code (that one wins).
    const link = new URLSearchParams(window.location.search).get('p')?.trim();
    if (!link) return;
    api.partnerResolve(link).then((r) => {
      try {
        localStorage.setItem(PARTNER_LINK_KEY, r.code);
      } catch {
        /* ignore */
      }
      const cur = load();
      setState({ ...cur, coupon: r.code });
      try {
        localStorage.setItem(KEY, JSON.stringify({ ...cur, coupon: r.code }));
      } catch {
        /* ignore */
      }
    }, () => undefined);
  }, []);
  // Keep tabs in step with each other.
  useEffect(() => {
    const on = (e: StorageEvent) => e.key === KEY && setState(load());
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  const save = useCallback((next: { items: CartItem[]; coupon: string }) => {
    setState(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private mode: cart lasts for this tab only */
    }
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      items: state.items,
      coupon: state.coupon,
      add: (item) => {
        const full: CartItem = { ...item, key: `${item.kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}` };
        save({ ...state, items: [...state.items, full].slice(-MAX_ITEMS) });
        track('add_to_cart', { value: item.shownPrice.amount, currency: item.shownPrice.currency, item_name: item.title, item_category: item.kind });
        return full;
      },
      remove: (key) => save({ ...state, items: state.items.filter((i) => i.key !== key) }),
      update: (key, patch) => save({ ...state, items: state.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) }),
      clear: () => save({ items: [], coupon: '' }),
      setCoupon: (coupon) => save({ ...state, coupon }),
    }),
    [state, save],
  );
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const c = useContext(CartCtx);
  if (!c) throw new Error('useCart outside CartProvider');
  return c;
}
