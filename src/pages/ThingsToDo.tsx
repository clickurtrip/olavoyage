import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { ActivityCard } from '@/components/Cards';
import { GetThereCapsules, isGetThere } from '@/components/GetThere';
import { Layout } from '@/components/Layout';
import { Crumbs, ErrorBox, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { cn, img } from '@/lib/utils';
import { useAsync, useTitle } from '@/lib/useAsync';
import { NotFound } from './InfoPages';

const SORTS = [
  ['popular', 'Most popular'],
  ['price', 'Price: low to high'],
  ['rating', 'Top rated'],
] as const;

export default function ThingsToDo() {
  const { city } = useParams();
  const [sp, setSp] = useSearchParams();
  const dests = useAsync(() => api.destinations(), []);
  const cats = useAsync(() => api.categories(), []);
  const list = useAsync(() => api.activities({ city }), [city]);
  const dest = dests.data?.find((d) => d.slug === city);
  useTitle(dest ? `Things to do in ${dest.name} · Ola Voyage` : 'Things to do in the UAE and Kenya · Ola Voyage');

  const q = sp.get('q') ?? '';
  const cat = sp.get('category') ?? '';
  const deals = sp.get('deals') === '1';
  const combos = sp.get('combos') === '1';
  const tp = sp.get('transfer');
  const mode = isGetThere(tp) ? tp : undefined;
  const sort = (sp.get('sort') ?? 'popular') as (typeof SORTS)[number][0];
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };

  const shown = useMemo(() => {
    let l = list.data ?? [];
    if (mode) l = l.filter((a) => !!a.modes?.[mode]);
    if (cat) l = l.filter((a) => a.categorySlug === cat);
    if (combos) l = l.filter((a) => a.badge === 'Combo');
    if (deals) l = l.filter((a) => a.wasPrice && a.wasPrice.amount > a.fromPrice.amount);
    if (q) {
      const words = q.toLowerCase().split(/\s+/).filter(Boolean);
      l = l.filter((a) => words.every((w) => `${a.name} ${a.category} ${a.cityName}`.toLowerCase().includes(w)));
    }
    const s = [...l];
    const priceOf = (a: (typeof s)[number]) => ((mode && a.modes?.[mode]) || a.fromPrice).amount;
    if (sort === 'price') s.sort((a, b) => priceOf(a) - priceOf(b));
    else if (sort === 'rating') s.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    else s.sort((a, b) => Number(!!b.popular) - Number(!!a.popular) || (b.reviews ?? 0) - (a.reviews ?? 0));
    return s;
  }, [list.data, cat, deals, combos, q, sort, mode]);
  const hasCombos = (list.data ?? []).some((a) => a.badge === 'Combo' && (!mode || !!a.modes?.[mode]));
  const usedCats = new Set((list.data ?? []).map((a) => a.categorySlug));

  if (city && dests.data && !dest) return <NotFound />;

  return (
    <Layout>
      <div className="wrap">
        <Crumbs items={[{ label: 'Home', to: '/' }, ...(dest ? [{ label: 'Things to do', to: '/things-to-do' }, { label: dest.name }] : [{ label: 'Things to do' }])]} />
        {dest ? (
          <section className="relative mt-5 flex min-h-[260px] items-end overflow-hidden rounded-3xl text-white">
            <img src={img(dest.heroImage)} alt={`${dest.name}`} className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_20%,rgba(0,0,0,.75))]" />
            <div className="relative p-6 sm:p-9">
              <p className="text-sm font-semibold text-lime">{dest.countryName}</p>
              <h1 className="text-[clamp(28px,4vw,46px)] font-extrabold">Things to do in {dest.name}</h1>
              {dest.tagline && <p className="mt-1 max-w-[60ch] text-white/90">{dest.tagline}</p>}
            </div>
          </section>
        ) : (
          <div className="pt-6">
            <h1 className="text-[clamp(26px,3.4vw,38px)] font-extrabold">Things to do in the UAE and Kenya</h1>
            <p className="mt-1 text-muted">Desert safaris, attraction tickets, cruises, theme parks and safaris. Instant confirmation on most.</p>
            <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
              {(dests.data ?? []).map((d) => (
                <Link key={d.slug} to={`/things-to-do/${d.slug}`} className="flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-white py-1.5 pr-4 pl-1.5 text-sm font-semibold hover:border-ink2">
                  <img src={img(d.heroImage)} alt="" className="size-8 rounded-full object-cover" />{d.name}
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 rounded-2xl bg-soft p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-4">
          <b className="shrink-0 text-sm">How will you get there?</b>
          <GetThereCapsules value={mode ?? ''} onChange={(v) => set('transfer', v)} allowNone />
        </div>

        <div className="sticky top-[64px] z-20 -mx-4 mt-5 flex flex-wrap items-center gap-3 border-b border-line bg-white/95 px-4 py-3 backdrop-blur md:top-[118px]">
          <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2 rounded-full border border-line bg-soft px-4 text-sm sm:max-w-[320px]">
            <Search className="size-4 text-muted" />
            <input value={q} onChange={(e) => set('q', e.target.value)} placeholder={`Search ${dest ? dest.name : 'all'} experiences`} className="w-full border-0 bg-transparent outline-none" />
            {q && <button type="button" aria-label="Clear search" onClick={() => set('q', '')}><X className="size-4" /></button>}
          </label>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            <button type="button" onClick={() => { const n = new URLSearchParams(sp); n.delete('category'); n.delete('combos'); setSp(n, { replace: true }); }} className={cn('h-10 rounded-full px-4 text-sm font-semibold whitespace-nowrap', !cat && !combos ? 'bg-char text-white' : 'bg-soft text-ink2')}>All</button>
            {(cats.data ?? []).filter((c) => usedCats.has(c.slug)).map((c) => (
              <button key={c.slug} type="button" onClick={() => { const n = new URLSearchParams(sp); n.delete('combos'); if (c.slug === cat) n.delete('category'); else n.set('category', c.slug); setSp(n, { replace: true }); }} className={cn('h-10 rounded-full px-4 text-sm font-semibold whitespace-nowrap', c.slug === cat ? 'bg-char text-white' : 'bg-soft text-ink2')}>{c.name}</button>
            ))}
            {hasCombos && <button type="button" onClick={() => { const n = new URLSearchParams(sp); n.delete('category'); if (combos) n.delete('combos'); else n.set('combos', '1'); setSp(n, { replace: true }); }} className={cn('h-10 rounded-full px-4 text-sm font-semibold whitespace-nowrap', combos ? 'bg-char text-white' : 'bg-soft text-ink2')}>Combos</button>}
            <button type="button" onClick={() => set('deals', deals ? '' : '1')} className={cn('h-10 rounded-full px-4 text-sm font-semibold whitespace-nowrap', deals ? 'bg-lime text-lime-ink' : 'bg-lime-soft text-lime-d')}>Deals</button>
          </div>
          <label className="ml-auto flex items-center gap-2 text-sm text-muted">
            Sort
            <select value={sort} onChange={(e) => set('sort', e.target.value === 'popular' ? '' : e.target.value)} className="h-10 rounded-full border border-line bg-white px-3 font-semibold text-ink outline-none">
              {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>

        <div className="py-7">
          {list.error ? (
            <ErrorBox message={list.error.message} onRetry={list.reload} />
          ) : list.loading && !list.data ? (
            <div className="grid grid-cols-1 gap-[22px] sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div>
          ) : shown.length ? (
            <>
              <p className="mb-4 text-sm text-muted">{shown.length} experience{shown.length === 1 ? '' : 's'}{mode === 'sic' ? ' with shared pickup' : mode === 'pvt' ? ' with a private car' : mode === 'direct' ? ' you can reach on your own' : ''}{mode === 'pvt' ? '. Prices per adult when 2 share a car; the exact car price shows on the next page.' : ''}</p>
              <div className="grid grid-cols-1 gap-x-[22px] gap-y-8 sm:grid-cols-2 lg:grid-cols-4">{shown.map((a) => <ActivityCard key={a.id} a={a} mode={mode} />)}</div>
            </>
          ) : (
            <div className="rounded-2xl bg-soft p-10 text-center">
              <p className="font-semibold">Nothing matches that search.</p>
              {(mode || cat || combos || deals || q) && <p className="mt-1 text-sm text-muted">Try removing a filter{mode ? ', or choose a different way of getting there' : ''}.</p>}
              <button type="button" className="mt-2 text-sm font-semibold text-lime-d underline" onClick={() => setSp(new URLSearchParams(), { replace: true })}>Clear filters</button>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
