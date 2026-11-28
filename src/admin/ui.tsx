// Small building blocks for the admin panel (approved mockup, 26 Nov 2026).
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export class AdminError extends Error {
  status: number;
  constructor(m: string, s: number) {
    super(m);
    this.status = s;
  }
}

export async function adminApi<T = unknown>(name: string, body?: object): Promise<T> {
  const res = await fetch(`/api/admin/${name}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json', 'x-vc-admin': '1' } : { 'x-vc-admin': '1' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('vc-admin-logout'));
    throw new AdminError((data as { error?: string }).error ?? 'Something went wrong.', res.status);
  }
  return data as T;
}

/** Load once; reload() after a change. */
export function useAdmin<T>(name: string, body?: object, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setError('');
    adminApi<T>(name, body).then(
      (d) => alive && setData(d),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, tick, ...deps]);
  return { data, error, reload: () => setTick((t) => t + 1), setData };
}

export const Card = ({ children, className, title, right }: { children: ReactNode; className?: string; title?: ReactNode; right?: ReactNode }) => (
  <section className={cn('rounded-2xl border border-line bg-white p-4 sm:p-5', className)}>
    {(title || right) && (
      <div className="mb-3 flex items-center justify-between gap-3">
        {title && <h2 className="m-0 text-[15px] font-bold text-ink">{title}</h2>}
        {right}
      </div>
    )}
    {children}
  </section>
);

export const Btn = ({ children, onClick, kind = 'primary', disabled, type = 'button', small }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'; small?: boolean }) => (
  <button
    type={type}
    onClick={onClick}
    disabled={disabled}
    className={cn(
      'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap disabled:opacity-50',
      small ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm',
      kind === 'primary' && 'bg-green text-white hover:bg-green-dark',
      kind === 'ghost' && 'border-[1.5px] border-line-strong bg-white text-ink hover:border-ink',
      kind === 'danger' && 'border-[1.5px] border-[#F3C7C3] bg-white text-[#B42318] hover:bg-[#FEF3F2]',
    )}
  >
    {children}
  </button>
);

export function Field({ label, hint, children, count, max }: { label: string; hint?: ReactNode; children: ReactNode; count?: number; max?: number }) {
  const over = max != null && count != null && count > max;
  return (
    <label className="mb-4 flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold text-ink">
        {label}
        {count != null && max != null && <span className={cn('ml-1.5 font-normal', over ? 'text-[#B54708]' : 'text-muted')}>· {count} / {max}</span>}
      </span>
      {children}
      {hint && <span className="text-[12px] leading-snug text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px] outline-none focus:border-green';

export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(inputCls, p.className)} />;
export const TextArea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cn(inputCls, 'resize-y', p.className)} />;

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="mb-3 flex items-center gap-2.5 text-left text-[14px]">
      <span className={cn('relative inline-block h-[22px] w-[38px] shrink-0 rounded-full transition-colors', on ? 'bg-green' : 'bg-line-strong')}>
        <span className={cn('absolute top-[3px] h-4 w-4 rounded-full bg-white transition-all', on ? 'left-[19px]' : 'left-[3px]')} />
      </span>
      {label}
    </button>
  );
}

export const Bar = ({ value, max }: { value: number; max: number }) => {
  const pct = Math.min(100, (value / max) * 100);
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
      <div className={cn('h-full', value > max ? 'bg-[#B54708]' : 'bg-green')} style={{ width: `${pct}%` }} />
    </div>
  );
};

export const Pill = ({ tone, children }: { tone: 'ok' | 'warn' | 'bad' | 'off'; children: ReactNode }) => (
  <span
    className={cn(
      'inline-block rounded-full px-2.5 py-0.5 text-[11.5px] font-bold whitespace-nowrap',
      tone === 'ok' && 'bg-green-soft text-green-dark',
      tone === 'warn' && 'bg-saffron-soft text-saffron-ink',
      tone === 'bad' && 'bg-[#FEE4E2] text-[#B42318]',
      tone === 'off' && 'bg-chip text-muted',
    )}
  >
    {children}
  </span>
);

export function Chips({ values, onChange, placeholder }: { values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const add = () => {
    const v = text.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setText('');
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-[10px] border-[1.5px] border-line-strong bg-white p-1.5 focus-within:border-green">
      {values.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full bg-chip px-2.5 py-1 text-[13px]">
          {v}
          <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="text-muted hover:text-ink">
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
        placeholder={placeholder}
        className="min-w-[140px] flex-grow border-0 bg-transparent px-1.5 py-1 text-[14px] outline-none"
      />
    </div>
  );
}

/** Image: upload (stored in the admin database) or a full https address. */
export function ImageField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const src = !value ? '' : value.startsWith('m_') ? `/media/${value}` : value;
  const upload = async (f: File) => {
    setErr('');
    if (f.size > 1_500_000) return setErr('Max 1.5 MB.');
    setBusy(true);
    try {
      const data = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = rej;
        r.readAsDataURL(f);
      });
      const { id } = await adminApi<{ id: string }>('media_upload', { name: f.name, mime: f.type, data });
      onChange(id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-paper">
        {src ? <img src={src} alt="" className="max-h-full max-w-full object-contain" /> : <span className="text-[11px] text-muted">Default</span>}
      </div>
      <div className="flex min-w-0 flex-grow flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex h-8 cursor-pointer items-center rounded-full border-[1.5px] border-line-strong bg-white px-3 text-[13px] font-semibold">
            {busy ? 'Uploading…' : 'Upload'}
            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
          </label>
          {value && (
            <button type="button" onClick={() => onChange('')} className="text-[13px] text-muted hover:text-ink">
              Use default
            </button>
          )}
        </div>
        <Input placeholder="or paste an https:// image address" value={value.startsWith('m_') ? '' : value} onChange={(e) => onChange(e.target.value.trim())} />
        {err && <span className="text-[12px] text-[#B42318]">{err}</span>}
      </div>
    </div>
  );
}

export function SaveBar({ dirty, saving, onSave, message, error }: { dirty: boolean; saving: boolean; onSave: () => void; message?: string; error?: string }) {
  return (
    <div className="flex items-center gap-3">
      {error ? <span className="text-[13px] text-[#B42318]">{error}</span> : message ? <span className="text-[13px] text-green">{message}</span> : dirty ? <span className="text-[13px] text-muted">Unsaved changes</span> : null}
      <Btn onClick={onSave} disabled={saving || !dirty}>
        {saving ? 'Saving…' : 'Save'}
      </Btn>
    </div>
  );
}

export const fmtDate = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
