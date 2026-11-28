// Small building blocks shared by every page (approved mockups, 28 Nov 2026).
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Star } from 'lucide-react';
import type { Money } from '@shared/types';
import { useCurrency } from '@/lib/currency';
import { cn } from '@/lib/utils';

type Variant = 'lime' | 'dark' | 'line' | 'ghost';
const VARIANTS: Record<Variant, string> = {
  lime: 'bg-lime text-lime-ink hover:brightness-95',
  dark: 'bg-char text-white hover:bg-char2',
  line: 'border-[1.5px] border-line bg-white text-ink hover:border-ink2',
  ghost: 'bg-transparent text-ink hover:bg-soft',
};
export const btnClass = (variant: Variant = 'lime', size: 'md' | 'sm' | 'lg' = 'md', block = false) =>
  cn(
    'inline-flex items-center justify-center gap-2 whitespace-nowrap font-bold transition disabled:cursor-not-allowed disabled:opacity-50',
    size === 'sm' ? 'h-9 rounded-[10px] px-3.5 text-[13.5px]' : size === 'lg' ? 'h-[52px] rounded-xl px-6 text-base' : 'h-12 rounded-xl px-5 text-[15px]',
    VARIANTS[variant],
    block && 'w-full',
  );

export function Btn({ variant = 'lime', size = 'md', block, className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'md' | 'sm' | 'lg'; block?: boolean }) {
  return <button type="button" {...p} className={cn(btnClass(variant, size, block), className)} />;
}

export function Pill({ tone = 'soft', className, children }: { tone?: 'lime' | 'soft' | 'white' | 'dark' | 'green' | 'warn' | 'sale'; className?: string; children: ReactNode }) {
  const t = {
    lime: 'bg-lime text-lime-ink',
    soft: 'bg-soft2 text-ink2',
    white: 'bg-white text-ink shadow-sm',
    dark: 'bg-[rgba(20,24,22,0.78)] text-white',
    green: 'bg-lime-soft text-lime-d',
    warn: 'bg-warn-soft text-warn',
    sale: 'bg-sale text-white',
  }[tone];
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', t, className)}>{children}</span>;
}

export function Rating({ value, count, className }: { value?: number; count?: number; className?: string }) {
  if (!value) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 text-sm', className)}>
      <Star className="size-4 fill-gold text-gold" aria-hidden />
      <b className="font-bold">{value.toFixed(1)}</b>
      {count ? <span className="text-muted">({count.toLocaleString('en')})</span> : null}
    </span>
  );
}

/** A price in the visitor's display currency. */
export function Price({ value, className }: { value: Money | number; className?: string }) {
  const { fmt } = useCurrency();
  return <span className={cn('tabular-nums', className)}>{fmt(value)}</span>;
}

export function FromPrice({ price, was, unit = 'adult' }: { price: Money; was?: Money; unit?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-1.5 text-[13px] text-muted">
      From
      {was && was.amount > price.amount ? <Price value={was} className="text-muted line-through" /> : null}
      <Price value={price} className="font-display text-lg font-extrabold text-ink" />
      {unit ? <span className="text-xs">/ {unit}</span> : null}
    </div>
  );
}

export const savePct = (price: Money, was?: Money) => (was && was.amount > price.amount ? Math.round((1 - price.amount / was.amount) * 100) : 0);

export function SectionHead({ title, sub, more }: { title: string; sub?: string; more?: { to: string; label: string } }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h2 className="text-[clamp(22px,2.6vw,28px)] font-extrabold">{title}</h2>
        {sub && <p className="mt-1 max-w-[60ch] text-muted">{sub}</p>}
      </div>
      {more && (
        <Link to={more.to} className="flex items-center gap-2 text-sm font-semibold">
          {more.label}
          <span className="grid size-9 place-items-center rounded-full bg-white shadow-[0_2px_10px_rgba(0,0,0,0.1)]">
            <ChevronRight className="size-4" />
          </span>
        </Link>
      )}
    </div>
  );
}

export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 border-b border-line py-3.5 text-[13.5px] text-muted">
      {items.map((c, i) => (
        <span key={c.label} className="flex items-center gap-2">
          {i > 0 && <ChevronRight className="size-3.5" aria-hidden />}
          {c.to ? <Link to={c.to} className="hover:text-ink">{c.label}</Link> : <b className="font-medium text-ink">{c.label}</b>}
        </span>
      ))}
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-2xl bg-soft2', className)} />;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-line bg-white p-6 text-center">
      <p className="font-semibold">{message}</p>
      {onRetry && (
        <Btn variant="line" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Btn>
      )}
    </div>
  );
}

export function Field({ label, children, className, error }: { label: string; children: ReactNode; className?: string; error?: string }) {
  return (
    <label className={cn('flex flex-col gap-0.5 rounded-xl border border-line bg-white px-3.5 py-2 focus-within:border-ink2', error && 'border-sale', className)}>
      <span className="text-xs text-muted">{label}</span>
      {children}
      {error && <span className="text-xs text-sale">{error}</span>}
    </label>
  );
}
export const inputClass = 'w-full border-0 bg-transparent p-0 text-[15px] font-medium outline-none placeholder:text-[#a3aaa6]';
