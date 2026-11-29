// "How will you get there?" choice used on the Things to do list and on each activity page.
// Ticket only (guest reaches the venue), shared pickup (SIC) or private car (PVT).
import { Bus, Car, Footprints } from 'lucide-react';
import type { GetThere, ModePrices } from '@shared/types';
import { cn } from '@/lib/utils';
import { Price } from './ui';

export const GET_THERE: { id: GetThere; label: string; short: string; icon: typeof Car }[] = [
  { id: 'direct', label: "I'll reach directly", short: 'No transfer', icon: Footprints },
  { id: 'sic', label: 'Shared transfer', short: 'Shared pickup', icon: Bus },
  { id: 'pvt', label: 'Private transfer', short: 'Private car', icon: Car },
];

export const isGetThere = (v: string | null | undefined): v is GetThere => v === 'direct' || v === 'sic' || v === 'pvt';

/** Capsule buttons. `allowNone` lets the list page show everything when nothing is picked. */
export function GetThereCapsules({ value, onChange, available, prices, allowNone, size = 'md' }: {
  value: GetThere | '';
  onChange: (v: GetThere | '') => void;
  available?: GetThere[];
  prices?: ModePrices;
  allowNone?: boolean;
  size?: 'sm' | 'md';
}) {
  const list = GET_THERE.filter((m) => !available || available.includes(m.id));
  return (
    <div role="radiogroup" aria-label="How will you get there?" className={cn('flex gap-2', size === 'sm' ? 'flex-wrap' : 'no-scrollbar overflow-x-auto')}>
      {list.map((m) => {
        const on = value === m.id;
        const price = prices?.[m.id];
        return (
          <button key={m.id} type="button" role="radio" aria-checked={on} onClick={() => onChange(on && allowNone ? '' : m.id)}
            className={cn('inline-flex shrink-0 items-center gap-2 rounded-full border text-left font-semibold whitespace-nowrap transition',
              size === 'sm' ? 'px-3 py-2 text-[13px]' : 'h-10 px-4 text-sm',
              on ? 'border-lime-d bg-lime-soft text-ink shadow-[inset_0_0_0_1px_var(--color-lime-d)]' : 'border-line bg-white text-ink2 hover:border-ink2')}>
            <m.icon className={cn('size-4 shrink-0', on ? 'text-lime-d' : 'text-muted')} />
            {m.label}
            {price && <span className="font-medium text-muted">from <Price value={price} /></span>}
          </button>
        );
      })}
    </div>
  );
}

/** Which ways of getting there an activity offers, cheapest first in the natural order. */
export const modesAvailable = (m?: ModePrices): GetThere[] => GET_THERE.map((x) => x.id).filter((id) => !!m?.[id]);
