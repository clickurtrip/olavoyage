// Admin panel screens. Data: /api/admin/* (Cloudflare D1). Prices, products and FAQs stay in ClickUrTrip (Bubble).
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AI_BOTS,
  DEFAULTS,
  EMPTY_PAGE,
  ID_PATTERNS,
  type HistoryRow,
  type NotFoundRow,
  type PageRow,
  type PageSeo,
  type RedirectRow,
  type SettingsKey,
  type SettingsMap,
} from '@shared/admin';
import { useTitle } from '@/lib/useAsync';
import { cn } from '@/lib/utils';
import type { Me } from './AdminApp';
import type { PartnerSaleView, PartnerTotals } from '@shared/types';
import { adminApi, Bar, Btn, Card, Chips, Field, fmtDate, ImageField, Input, Pill, SaveBar, TextArea, Toggle, useAdmin } from './ui';

const H1 = ({ children, right }: { children: ReactNode; right?: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3">
    <h1 className="font-display m-0 text-[26px] font-extrabold">{children}</h1>
    {right}
  </div>
);
/** Page keys in the address bar: '/' becomes '~' (React Router doesn't keep %2F). */
const ek = (k: string) => encodeURIComponent(k.replace(/\//g, '~'));
const dk = (k: string) => decodeURIComponent(k).replace(/~/g, '/');

const Err = ({ msg }: { msg: string }) => (msg ? <p className="m-0 rounded-xl bg-[#FEF3F2] p-3 text-sm text-[#B42318]">{msg}</p> : null);
const Loading = () => <p className="m-0 text-sm text-muted">Loading…</p>;
const Note = ({ children }: { children: ReactNode }) => <p className="m-0 rounded-xl bg-saffron-soft p-3 text-[13px] leading-relaxed text-saffron-deep">{children}</p>;

// ---------- Settings sections (shared load/save) ----------

function useSection<K extends SettingsKey>(key: K) {
  const all = useAdmin<SettingsMap>('settings_get');
  const [draft, setDraft] = useState<SettingsMap[K] | null>(null);
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (all.data && !draft) {
      setDraft(all.data[key]);
      setSaved(JSON.stringify(all.data[key]));
    }
  }, [all.data, draft, key]);
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const r = await adminApi<{ value: SettingsMap[K] }>('settings_save', { key, value: draft });
      setDraft(r.value);
      setSaved(JSON.stringify(r.value));
      setMessage('Saved. Live on the website within a minute or two.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };
  const dirty = !!draft && JSON.stringify(draft) !== saved;
  const bar = <SaveBar dirty={dirty} saving={saving} onSave={() => void save()} message={message} error={error} />;
  return { draft, setDraft, bar, loadError: all.error };
}

// ---------- Dashboard ----------

type Dash = {
  score: number;
  pages: { total: number; indexable: number; countries: number };
  notFound: { paths: number; hits: number; newPaths: number; top: { path: string; hits: number }[] };
  tags: Record<string, boolean>;
  issues: { key: string; path: string; label: string; issue: string }[];
  issueCount: number;
  history: { id: number; at: string; email: string; summary: string }[];
  applications: { count: number; value: number };
};

export function Dashboard() {
  useTitle('Dashboard · Ola Voyage admin');
  const { data, error } = useAdmin<Dash>('dashboard');
  if (error) return <Err msg={error} />;
  if (!data) return <Loading />;
  const tagsOn = Object.values(data.tags).filter(Boolean).length;
  const stat = (k: string, v: ReactNode, sub: ReactNode, tone = '') => (
    <Card>
      <p className="m-0 text-xs text-muted">{k}</p>
      <p className={cn('font-display m-0 text-[28px] font-extrabold', tone)}>{v}</p>
      <div className="text-xs text-muted">{sub}</div>
    </Card>
  );
  return (
    <>
      <H1 right={<a href="/" target="_blank" rel="noreferrer" className="text-sm font-semibold">View site ↗</a>}>Dashboard</H1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stat('SEO health', `${data.score}/100`, <Bar value={data.score} max={100} />, data.score >= 80 ? 'text-green' : 'text-[#B54708]')}
        {stat('Pages in Google', data.pages.indexable, `${data.pages.countries} products and routes · ${data.pages.total - data.pages.countries} pages`)}
        {stat('404s this week', data.notFound.paths, `${data.notFound.hits} visits · ${data.notFound.newPaths} new`, data.notFound.paths ? 'text-[#B54708]' : '')}
        {stat('Tracking', `${tagsOn} / 7`, Object.entries(data.tags).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(', ') || 'Nothing set up yet')}
      </div>
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card title={`Needs attention (${data.issueCount})`}>
          {data.issues.length === 0 ? (
            <p className="m-0 text-sm text-muted">Nothing to fix. 🎉</p>
          ) : (
            <table className="w-full text-[13px]">
              <tbody>
                {data.issues.map((i, n) => (
                  <tr key={n} className="border-t border-line-soft">
                    <td className="py-2 pr-2">{i.label}</td>
                    <td className="py-2 pr-2 text-muted">{i.issue}</td>
                    <td className="py-2 text-right">
                      <Link to={`/admin/pages/${ek(i.key)}`}><Pill tone="warn">Fix</Pill></Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.notFound.top.length > 0 && (
            <div className="mt-3 border-t border-line-soft pt-3 text-[13px]">
              <p className="m-0 mb-1 font-semibold">Most visited missing pages</p>
              {data.notFound.top.map((t) => (
                <div key={t.path} className="flex justify-between py-1">
                  <span className="truncate">{t.path}</span>
                  <Link to={`/admin/redirects?from=${encodeURIComponent(t.path)}`}><Pill tone="bad">{t.hits} visits · Redirect</Pill></Link>
                </div>
              ))}
            </div>
          )}
        </Card>
        <div className="flex flex-col gap-3">
          <Card title="Applications this week">
            <p className="font-display m-0 text-[26px] font-extrabold">{data.applications.count}</p>
            <p className="m-0 text-xs text-muted">₹{Math.round(data.applications.value).toLocaleString('en-IN')} total · see <Link to="/admin/leads">Leads</Link> for sources</p>
          </Card>
          <Card title="Recent changes">
            {data.history.length === 0 ? (
              <p className="m-0 text-sm text-muted">No changes yet.</p>
            ) : (
              data.history.map((h) => (
                <div key={h.id} className="flex justify-between gap-2 border-t border-line-soft py-2 text-[13px] first:border-0">
                  <span>{h.summary}</span>
                  <span className="shrink-0 text-muted">{h.email.split('@')[0]} · {fmtDate(h.at)}</span>
                </div>
              ))
            )}
            <p className="m-0 mt-2 text-xs text-muted">Every change can be undone from <Link to="/admin/history">History</Link>.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

// ---------- Global SEO ----------

export function GlobalScreen() {
  useTitle('Global settings · Ola Voyage admin');
  const { draft: g, setDraft, bar, loadError } = useSection('global');
  if (loadError) return <Err msg={loadError} />;
  if (!g) return <Loading />;
  const set = <K extends keyof typeof g>(k: K, v: (typeof g)[K]) => setDraft({ ...g, [k]: v });
  const setOrg = <K extends keyof typeof g.org>(k: K, v: (typeof g.org)[K]) => setDraft({ ...g, org: { ...g.org, [k]: v } });
  return (
    <>
      <H1 right={bar}>Global settings (SEO & company)</H1>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Website titles and descriptions">
          <Field label="Home page title" count={g.homeTitle.length} max={60}><Input value={g.homeTitle} onChange={(e) => set('homeTitle', e.target.value)} /></Field>
          <Field label="Home page description" count={g.homeDescription.length} max={160}><TextArea value={g.homeDescription} onChange={(e) => set('homeDescription', e.target.value)} /></Field>
          <Field label="Default description" hint="Used for any page without its own description." count={g.defaultDescription.length} max={160}><TextArea value={g.defaultDescription} onChange={(e) => set('defaultDescription', e.target.value)} /></Field>
          <Field label="Title ending" hint={'Added to custom page titles that don\'t already mention Ola Voyage, e.g. " | Ola Voyage".'}><Input value={g.titleSuffix} onChange={(e) => set('titleSuffix', e.target.value)} /></Field>
          <Field label="Preferred address (canonical domain)" hint="www and http always forward here."><Input value={g.canonicalHost} onChange={(e) => set('canonicalHost', e.target.value)} /></Field>
          <Toggle on={g.defaultIndex} onChange={(v) => set('defaultIndex', v)} label="Show pages in Google by default (each page can override)" />
        </Card>
        <Card title="Logos and sharing images">
          <Field label="Organisation logo (Google and AI answers)"><ImageField value={g.logo} onChange={(v) => set('logo', v)} /></Field>
          <Field label="Favicon (browser tab icon)" hint="Square PNG, 512 × 512 works best."><ImageField value={g.favicon} onChange={(v) => set('favicon', v)} /></Field>
          <Field label="Default social image (WhatsApp, Facebook, LinkedIn)" hint="1200 × 630. Country pages use their own photo."><ImageField value={g.ogImage} onChange={(v) => set('ogImage', v)} /></Field>
          <Field label="Default X / Twitter image" hint="Empty = same as the social image."><ImageField value={g.twitterImage} onChange={(v) => set('twitterImage', v)} /></Field>
          <Field label="X / Twitter handle"><Input placeholder="@olavoyage" value={g.twitterHandle} onChange={(e) => set('twitterHandle', e.target.value)} /></Field>
        </Card>
        <Card title="Company details (invoices, vouchers and emails)" className="lg:col-span-2">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Legal company name" hint="As on the trade licence."><Input value={g.org.legalName} onChange={(e) => setOrg('legalName', e.target.value)} /></Field>
            <Field label="VAT TRN" hint="15 digits. Empty = invoices show no VAT line."><Input value={g.org.trn} onChange={(e) => setOrg('trn', e.target.value)} /></Field>
            <Field label="Company address" hint="One line, as it should print on invoices."><Input value={g.org.address} onChange={(e) => setOrg('address', e.target.value)} /></Field>
            <Field label="Bookings email" hint="Shown on vouchers, invoices and the booking pages."><Input value={g.org.bookingsEmail} onChange={(e) => setOrg('bookingsEmail', e.target.value)} /></Field>
            <Field label="New booking alert to (team)" hint="Each paid booking is emailed here with what to do. Separate several with commas."><Input value={g.org.opsEmails} onChange={(e) => setOrg('opsEmails', e.target.value)} /></Field>
          </div>
        </Card>
        <Card title="Business information (structured data for Google and AI)" className="lg:col-span-2">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Business name"><Input value={g.org.name} onChange={(e) => setOrg('name', e.target.value)} /></Field>
            <Field label="Support email"><Input value={g.org.email} onChange={(e) => setOrg('email', e.target.value)} /></Field>
            <Field label="Phone"><Input placeholder="+91 …" value={g.org.phone} onChange={(e) => setOrg('phone', e.target.value)} /></Field>
            <Field label="WhatsApp"><Input placeholder="+91 …" value={g.org.whatsapp} onChange={(e) => setOrg('whatsapp', e.target.value)} /></Field>
            <Field label="Opening hours" hint="Format: Mo-Sa 09:00-20:00"><Input value={g.org.openingHours} onChange={(e) => setOrg('openingHours', e.target.value)} /></Field>
            <Field label="Founded (year)"><Input value={g.org.foundingYear} onChange={(e) => setOrg('foundingYear', e.target.value)} /></Field>
          </div>
          <Field label="About the business (short, factual)" count={g.org.description.length} max={500}><TextArea value={g.org.description} onChange={(e) => setOrg('description', e.target.value)} /></Field>
          <Field label="Social profiles" hint="Full https:// links: Instagram, Facebook, LinkedIn, YouTube, X. Press Enter after each."><Chips values={g.org.sameAs} onChange={(v) => setOrg('sameAs', v)} placeholder="https://instagram.com/olavoyage" /></Field>
          <p className="m-0 text-xs text-muted">Office addresses (Mumbai, Nagpur, Dubai) come from the Contact page.</p>
        </Card>
      </div>
    </>
  );
}

// ---------- Tracking & consent ----------

const TAGS: { key: keyof SettingsMap['tracking']; label: string; ph: string; help?: string }[] = [
  { key: 'ga4', label: 'Google Analytics 4', ph: 'G-XXXXXXXXXX' },
  { key: 'gtm', label: 'Google Tag Manager', ph: 'GTM-XXXXXXX', help: 'If you use Tag Manager, set up the other tools inside it OR here, not both.' },
  { key: 'adsId', label: 'Google Ads conversion ID', ph: 'AW-123456789' },
  { key: 'adsPurchaseLabel', label: 'Google Ads: purchase label', ph: 'aB3dEf_GhIj', help: 'Fires when a payment is confirmed, with the amount.' },
  { key: 'adsLeadLabel', label: 'Google Ads: lead label', ph: 'Kl9mNoPq', help: 'Fires when someone sends an enquiry or taps WhatsApp.' },
  { key: 'metaPixel', label: 'Meta (Facebook) Pixel', ph: '123456789012345' },
  { key: 'clarity', label: 'Microsoft Clarity', ph: 'abcd1234ef' },
  { key: 'pinterest', label: 'Pinterest Tag', ph: '2612345678901' },
  { key: 'bingUet', label: 'Microsoft Ads (Bing UET)', ph: '12345678' },
];

const EVENTS: [string, string][] = [
  ['page_view', 'Every page viewed'],
  ['view_item', 'Activity, package or transfer route viewed'],
  ['search', 'Search used (tours or transfers)'],
  ['add_to_cart', 'Item added to the cart (value in AED)'],
  ['begin_checkout', 'Checkout opened'],
  ['login', 'Email code verified'],
  ['add_payment_info', 'Pay clicked (booking created)'],
  ['purchase', 'Payment confirmed (value in AED, once per booking)'],
  ['generate_lead', 'Enquiry sent or WhatsApp tapped on a package'],
  ['contact_click', 'Email, phone or WhatsApp link clicked'],
];

export function TrackingScreen() {
  useTitle('Tracking · Ola Voyage admin');
  const t = useSection('tracking');
  const v = useSection('verification');
  const [tab, setTab] = useState<'tags' | 'events' | 'consent' | 'verify'>('tags');
  if (t.loadError) return <Err msg={t.loadError} />;
  if (!t.draft || !v.draft) return <Loading />;
  const d = t.draft;
  const set = (k: keyof typeof d, val: unknown) => t.setDraft({ ...d, [k]: val });
  const status = (k: string, val: string) => (!val ? <Pill tone="off">Off</Pill> : ID_PATTERNS[k]?.test(val) ? <Pill tone="ok">✓ Valid</Pill> : <Pill tone="bad">Check format</Pill>);
  const both = d.gtm && (d.ga4 || d.metaPixel || d.clarity || d.pinterest || d.bingUet);
  return (
    <>
      <H1 right={tab === 'verify' ? v.bar : t.bar}>Tracking & consent</H1>
      <div className="flex flex-wrap gap-1.5">
        {(['tags', 'events', 'consent', 'verify'] as const).map((k) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn('rounded-full border px-3.5 py-1.5 text-[13px] font-semibold', tab === k ? 'border-green bg-green text-white' : 'border-line bg-white')}>
            {{ tags: 'Tags', events: 'Events', consent: 'Consent banner', verify: 'Verification' }[k]}
          </button>
        ))}
      </div>
      {tab === 'tags' && (
        <>
          <Card>
            {TAGS.map((g) => (
              <div key={g.key} className="grid items-center gap-2 border-t border-line-soft py-3 first:border-0 sm:grid-cols-[220px_1fr_110px]">
                <b className="text-[14px]">{g.label}</b>
                <div>
                  <Input placeholder={g.ph} value={String(d[g.key] ?? '')} onChange={(e) => set(g.key, e.target.value.trim())} />
                  {g.help && <p className="m-0 mt-1 text-xs text-muted">{g.help}</p>}
                </div>
                <div className="sm:text-right">{status(g.key, String(d[g.key] ?? ''))}</div>
              </div>
            ))}
            <div className="border-t border-line-soft pt-3">
              <Toggle on={d.enhancedConversions} onChange={(val) => set('enhancedConversions', val)} label="Google Ads enhanced conversions (sends the customer's email, hashed by Google, only with consent)" />
            </div>
          </Card>
          {both && <Note>Tag Manager is on, and so are other tags here. If those tools are also set up inside Tag Manager, visits will be counted twice. Keep each tool in one place.</Note>}
          <Note>IDs only, no pasted code. Changes reach the website within a minute or two.</Note>
        </>
      )}
      {tab === 'events' && (
        <Card title="Events sent to every tag that is on">
          <table className="w-full text-[13px]">
            <tbody>
              {EVENTS.map(([n, w]) => (
                <tr key={n} className="border-t border-line-soft first:border-0">
                  <td className="py-2 pr-3 font-mono text-[12.5px]">{n}</td>
                  <td className="py-2 text-muted">{w}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="m-0 mt-3 text-xs text-muted">Meta gets the matching standard events (ViewContent, Search, InitiateCheckout, AddPaymentInfo, Purchase, Lead, SubmitApplication, Contact). Tag Manager gets each event in the data layer with the same name.</p>
        </Card>
      )}
      {tab === 'consent' && (
        <Card title="Cookie consent banner">
          <Toggle on={d.consent.enabled} onChange={(val) => set('consent', { ...d.consent, enabled: val })} label="Ask visitors before turning on analytics and ad tags (recommended in India under the DPDP Act)" />
          <Field label="Banner text" count={d.consent.text.length} max={300}><TextArea value={d.consent.text} onChange={(e) => set('consent', { ...d.consent, text: e.target.value })} /></Field>
          <p className="m-0 text-xs text-muted">Google tags use Consent Mode: before a choice they only send cookieless pings. Meta, Pinterest, Bing and Clarity load only after “Accept”. The banner shows only when at least one tag is set up.</p>
        </Card>
      )}
      {tab === 'verify' && (
        <Card title="Site verification codes">
          {(
            [
              ['google', 'Google Search Console', 'Only if you verify with an HTML tag. Domain (DNS) verification needs nothing here.'],
              ['bing', 'Bing Webmaster Tools', ''],
              ['pinterest', 'Pinterest', ''],
              ['facebook', 'Facebook / Meta domain', ''],
              ['yandex', 'Yandex', ''],
            ] as [keyof SettingsMap['verification'], string, string][]
          ).map(([k, label, hint]) => (
            <Field key={k} label={label} hint={hint || 'Paste the code, or the whole <meta …> tag; we keep only the code.'}>
              <Input value={v.draft![k]} onChange={(e) => v.setDraft({ ...v.draft!, [k]: e.target.value })} />
            </Field>
          ))}
        </Card>
      )}
    </>
  );
}

// ---------- Pages ----------

export function PagesScreen() {
  useTitle('Pages · Ola Voyage admin');
  const { data, error } = useAdmin<PageRow[]>('pages_list');
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);
  const rows = useMemo(() => (data ?? []).filter((r) => (!q || `${r.label} ${r.path}`.toLowerCase().includes(q.toLowerCase())) && (!only || r.issues.length)), [data, q, only]);
  if (error) return <Err msg={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <H1>Pages</H1>
      <div className="flex flex-wrap items-center gap-3">
        <Input className="max-w-[320px]" placeholder="Search pages" value={q} onChange={(e) => setQ(e.target.value)} />
        <Toggle on={only} onChange={setOnly} label={`Only pages with issues (${data.filter((r) => r.issues.length).length})`} />
      </div>
      <Card className="p-0 sm:p-0">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="text-left text-muted">
              <th className="px-4 py-2.5 font-semibold">Page</th>
              <th className="hidden px-2 py-2.5 font-semibold md:table-cell">Title in Google</th>
              <th className="px-2 py-2.5 font-semibold">Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line-soft">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    {r.heroImage && <img src={r.heroImage} alt="" className="h-5 w-7 shrink-0 rounded object-cover" />}
                    <div>
                      <div className="font-semibold">{r.label}</div>
                      <div className="text-xs text-muted">{r.path}</div>
                    </div>
                  </div>
                </td>
                <td className="hidden max-w-[420px] px-2 py-2.5 md:table-cell">
                  <div className="truncate">{r.title}</div>
                </td>
                <td className="px-2 py-2.5">
                  {!r.indexable ? <Pill tone="off">Hidden</Pill> : r.issues.length ? <Pill tone="warn">{r.issues.length} to fix</Pill> : <Pill tone="ok">Good</Pill>}
                  {r.edited && <span className="ml-1.5 text-[11px] text-muted">edited</span>}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Link to={`/admin/pages/${ek(r.key)}`} className="font-semibold">Edit</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

type PageDetail = { key: string; kind: string; label: string; isoCode?: string; heroImage?: string; path: string; defaultSlug?: string; defaults: { title: string; description: string }; override: PageSeo; host: string; defaultIndex: boolean };

function pageChecks(title: string, desc: string, p: PageSeo, kind: string, indexable: boolean) {
  const out: { ok: boolean; text: string }[] = [];
  out.push({ ok: title.length >= 30 && title.length <= 60, text: `Title length ${title.length} (30 to 60)` });
  out.push({ ok: desc.length >= 70 && desc.length <= 160, text: `Description length ${desc.length} (70 to 160)` });
  if (p.focus) {
    const f = p.focus.toLowerCase();
    out.push({ ok: title.toLowerCase().includes(f), text: 'Focus keyword in title' });
    out.push({ ok: desc.toLowerCase().includes(f), text: 'Focus keyword in description' });
  } else out.push({ ok: false, text: 'No focus keyword set' });
  if (kind !== 'static') out.push({ ok: !!p.heroAlt, text: p.heroAlt ? 'Image alt text set' : 'Image alt text missing' });
  out.push({ ok: indexable, text: indexable ? 'Visible in Google' : 'Hidden from Google' });
  return out;
}

export function PageEdit() {
  const { key = '' } = useParams();
  const pageKey = dk(key);
  const navigate = useNavigate();
  const { data, error } = useAdmin<PageDetail>('page_get', { key: pageKey }, [pageKey]);
  const [p, setP] = useState<PageSeo | null>(null);
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useTitle(`${data?.label ?? 'Page'} · Ola Voyage admin`);
  useEffect(() => {
    if (data) {
      const o = { ...EMPTY_PAGE, ...data.override };
      setP(o);
      setSaved(JSON.stringify(o));
    }
  }, [data]);
  if (error) return <Err msg={error} />;
  if (!data || !p) return <Loading />;
  const set = <K extends keyof PageSeo>(k: K, v: PageSeo[K]) => setP({ ...p, [k]: v });
  const title = p.title || data.defaults.title;
  const desc = p.description || data.defaults.description;
  const path = data.path;
  const indexable = p.index === 'default' ? data.defaultIndex : p.index === 'index';
  const checks = pageChecks(title, desc, p, data.kind, indexable);
  const dirty = JSON.stringify(p) !== saved;
  const save = async () => {
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await adminApi('page_save', { key: pageKey, data: p });
      setSaved(JSON.stringify(p));
      setMsg('Saved. Live within a minute or two.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <H1 right={<div className="flex items-center gap-2"><a href={path} target="_blank" rel="noreferrer" className="text-sm font-semibold">Open page ↗</a><SaveBar dirty={dirty} saving={saving} onSave={() => void save()} message={msg} error={err} /></div>}>
        <span className="inline-flex items-center gap-2">
          {data.heroImage && <img src={data.heroImage} alt="" className="h-7 w-10 rounded object-cover" />}
          {data.label}
        </span>
      </H1>
      <button type="button" onClick={() => navigate('/admin/pages')} className="-mt-2 self-start text-sm text-muted hover:text-ink">← All pages</button>
      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <Field label="SEO title" count={title.length} max={60} hint={p.title ? 'Custom title.' : 'Automatic (prices and days update by themselves). Type to replace it.'}>
            <Input value={p.title} placeholder={data.defaults.title} onChange={(e) => set('title', e.target.value)} />
            <Bar value={title.length} max={60} />
          </Field>
          <Field label="Meta description" count={desc.length} max={160} hint={p.description ? '' : 'Automatic. Type to replace it.'}>
            <TextArea value={p.description} placeholder={data.defaults.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="Canonical URL" hint="Leave empty (this page). Only set it if another address should be treated as the main version.">
            <Input value={p.canonical} placeholder={`${data.host}${path}`} onChange={(e) => set('canonical', e.target.value.trim())} />
          </Field>
          <Field label="Focus keyword" hint="The main search phrase for this page. Used for the checks on the right.">
            <Input value={p.focus} placeholder="e.g. desert safari dubai" onChange={(e) => set('focus', e.target.value)} />
          </Field>
          <Field label="Secondary keywords" hint="Press Enter after each.">
            <Chips values={p.secondary} onChange={(v) => set('secondary', v)} placeholder="Add a keyword" />
          </Field>
          <Field label="Search engine visibility">
            <select value={p.index} onChange={(e) => set('index', e.target.value as PageSeo['index'])} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]">
              <option value="default">Default ({data.defaultIndex ? 'show in Google' : 'hidden'})</option>
              <option value="index">Show in Google and sitemap</option>
              <option value="noindex">Hide from Google (noindex)</option>
            </select>
          </Field>
          {data.kind !== 'static' && (
            <Field label="Main image alt text" hint="Describes the main photo for Google Images and screen readers.">
              <div className="flex items-center gap-3">
                {data.heroImage && <img src={data.heroImage.startsWith('//') ? `https:${data.heroImage}` : data.heroImage} alt="" className="h-12 w-20 shrink-0 rounded-lg object-cover" />}
                <Input value={p.heroAlt} placeholder={`e.g. ${data.label} skyline at sunset`} onChange={(e) => set('heroAlt', e.target.value)} />
              </div>
            </Field>
          )}
          <Field label="Social sharing image" hint={data.kind !== 'static' ? 'Empty = the main product photo.' : 'Empty = the default social image.'}>
            <ImageField value={p.ogImage} onChange={(v) => set('ogImage', v)} />
          </Field>
        </Card>
        <div className="flex flex-col gap-3">
          <Card title="Google preview">
            <div className="rounded-xl border border-line p-3">
              <div className="text-[12.5px] text-[#1a6b3c]">{data.host.replace('https://', '')} › {path.split('/').filter(Boolean).join(' › ')}</div>
              <div className="my-0.5 text-[17px] leading-snug text-[#1a0dab]">{title.length > 62 ? `${title.slice(0, 60)}…` : title}</div>
              <div className="text-[13px] leading-snug text-[#4d5156]">{desc.length > 162 ? `${desc.slice(0, 158)}…` : desc}</div>
            </div>
          </Card>
          <Card title="Checks">
            {checks.map((c) => (
              <div key={c.text} className={cn('py-1 text-[13px]', c.ok ? 'text-green' : 'text-[#B54708]')}>
                {c.ok ? '✓' : '!'} {c.text}
              </div>
            ))}
          </Card>
          <Note>Prices, photos, itineraries and FAQs come from ClickUrTrip. This screen only controls how the page appears in Google and on social media.</Note>
        </div>
      </div>
    </>
  );
}

// ---------- Redirects ----------

export function RedirectsScreen() {
  useTitle('Redirects · Ola Voyage admin');
  const { data, error, reload } = useAdmin<RedirectRow[]>('redirects_list');
  const init = new URLSearchParams(window.location.search).get('from') ?? '';
  const [form, setForm] = useState({ from: init, to: '', code: 301, note: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      await adminApi('redirect_save', form);
      setForm({ from: '', to: '', code: 301, note: '' });
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async (from: string) => {
    if (!confirm(`Remove the redirect for ${from}?`)) return;
    await adminApi('redirect_delete', { from }).catch((e: Error) => setErr(e.message));
    reload();
  };
  return (
    <>
      <H1>Redirects</H1>
      <Card title="Add or change a redirect">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_160px]">
          <Field label="From (old path)"><Input placeholder="/old-page" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value.trim() })} /></Field>
          <Field label="To"><Input placeholder="/things-to-do/dubai or https://…" disabled={form.code === 410} value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value.trim() })} /></Field>
          <Field label="Type">
            <select value={form.code} onChange={(e) => setForm({ ...form, code: Number(e.target.value) })} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]">
              <option value={301}>301 Permanent</option>
              <option value={302}>302 Temporary</option>
              <option value={410}>410 Gone (removed)</option>
            </select>
          </Field>
        </div>
        <Field label="Note (optional)"><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        <Err msg={err} />
        <div className="mt-2"><Btn onClick={() => void save()} disabled={busy || !form.from}>{busy ? 'Saving…' : 'Save redirect'}</Btn></div>
      </Card>
      {error ? <Err msg={error} /> : !data ? <Loading /> : (
        <Card className="p-0 sm:p-0">
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-muted"><th className="px-4 py-2.5">From</th><th className="px-2 py-2.5">To</th><th className="px-2 py-2.5">Type</th><th className="px-2 py-2.5">Visits</th><th /></tr></thead>
            <tbody>
              {data.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-muted">No redirects yet.</td></tr>}
              {data.map((r) => (
                <tr key={r.from} className="border-t border-line-soft">
                  <td className="px-4 py-2.5 font-mono text-[12.5px]">{r.from}{r.auto ? <span className="ml-1.5 font-sans text-[11px] text-muted">auto</span> : null}</td>
                  <td className="px-2 py-2.5 font-mono text-[12.5px]">{r.code === 410 ? '—' : r.to}</td>
                  <td className="px-2 py-2.5">{r.code}</td>
                  <td className="px-2 py-2.5">{r.hits}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button type="button" className="mr-3 font-semibold text-green" onClick={() => setForm({ from: r.from, to: r.to, code: r.code, note: r.note })}>Edit</button>
                    <button type="button" className="text-[#B42318]" onClick={() => void remove(r.from)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

// ---------- 404s ----------

export function NotFoundScreen() {
  useTitle('404s · Ola Voyage admin');
  const { data, error, reload } = useAdmin<NotFoundRow[]>('notfound_list');
  const navigate = useNavigate();
  if (error) return <Err msg={error} />;
  if (!data) return <Loading />;
  const clear = async (path: string) => {
    await adminApi('notfound_delete', { path });
    reload();
  };
  return (
    <>
      <H1 right={data.length > 0 && <Btn kind="ghost" small onClick={() => confirm('Clear the whole 404 log?') && void clear('*')}>Clear all</Btn>}>404s (missing pages)</H1>
      <p className="m-0 text-sm text-muted">Addresses visitors opened that don't exist. Send the useful ones to a real page with a redirect.</p>
      <Card className="p-0 sm:p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-muted"><th className="px-4 py-2.5">Path</th><th className="px-2 py-2.5">Visits</th><th className="hidden px-2 py-2.5 md:table-cell">Came from</th><th className="px-2 py-2.5">Last seen</th><th /></tr></thead>
          <tbody>
            {data.length === 0 && <tr><td colSpan={5} className="px-4 py-4 text-muted">No missing pages recorded. 🎉</td></tr>}
            {data.map((r) => (
              <tr key={r.path} className="border-t border-line-soft">
                <td className="max-w-[320px] truncate px-4 py-2.5 font-mono text-[12.5px]">{r.path}</td>
                <td className="px-2 py-2.5">{r.hits}</td>
                <td className="hidden max-w-[240px] truncate px-2 py-2.5 text-muted md:table-cell">{r.referrer || '—'}</td>
                <td className="px-2 py-2.5 whitespace-nowrap text-muted">{fmtDate(r.lastSeen)}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <button type="button" className="mr-3 font-semibold text-green" onClick={() => navigate(`/admin/redirects?from=${encodeURIComponent(r.path)}`)}>Redirect</button>
                  <button type="button" className="text-muted hover:text-ink" onClick={() => void clear(r.path)}>Ignore</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

// ---------- Sitemap & robots ----------

export function RobotsScreen() {
  useTitle('Sitemap & robots · Ola Voyage admin');
  const r = useSection('robots');
  const s = useSection('sitemap');
  const [robots, setRobots] = useState('');
  useEffect(() => {
    fetch('/robots.txt', { cache: 'no-store' }).then((x) => x.text()).then(setRobots, () => undefined);
  }, []);
  if (r.loadError) return <Err msg={r.loadError} />;
  if (!r.draft || !s.draft) return <Loading />;
  return (
    <>
      <H1>Sitemap & robots</H1>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Sitemaps" right={s.bar}>
          <p className="m-0 mb-3 text-sm text-muted">Built automatically from the tours, packages and transfer routes on sale and the pages that are visible in Google.</p>
          <ul className="m-0 mb-3 flex list-none flex-col gap-1 p-0 text-sm">
            <li><a href="/sitemap.xml" target="_blank" rel="noreferrer">/sitemap.xml</a> <span className="text-muted">(index: submit this one to Google)</span></li>
            <li><a href="/sitemap-pages.xml" target="_blank" rel="noreferrer">/sitemap-pages.xml</a></li>
            <li><a href="/sitemap-images.xml" target="_blank" rel="noreferrer">/sitemap-images.xml</a></li>
          </ul>
          <Toggle on={s.draft.includeImages} onChange={(v) => s.setDraft({ ...s.draft!, includeImages: v })} label="Include the image sitemap" />
          <Field label="Leave these paths out" hint="Press Enter after each, e.g. /terms"><Chips values={s.draft.excludePaths} onChange={(v) => s.setDraft({ ...s.draft!, excludePaths: v })} placeholder="/path" /></Field>
          <p className="m-0 text-xs text-muted">Pages set to “Hide from Google” or with another canonical address are left out automatically. A blog sitemap will be added with the blog.</p>
        </Card>
        <Card title="robots.txt" right={r.bar}>
          <Field label="Extra rules for all crawlers" hint='One per line: "Disallow: /path" or "Allow: /path". Private areas (/api, /admin, applications, payments) are always blocked.'>
            <TextArea rows={4} value={r.draft.extraRules.join('\n')} onChange={(e) => r.setDraft({ ...r.draft!, extraRules: e.target.value.split('\n') })} />
          </Field>
          <p className="m-0 mb-1 text-[13px] font-semibold">Live file</p>
          <pre className="m-0 max-h-[260px] overflow-auto rounded-xl bg-paper p-3 text-[12px] leading-relaxed">{robots || '…'}</pre>
        </Card>
      </div>
    </>
  );
}

// ---------- AI search ----------

const BOT_INFO: Record<string, string> = {
  GPTBot: 'OpenAI training', 'ChatGPT-User': 'ChatGPT browsing for a user', 'OAI-SearchBot': 'ChatGPT search results', ClaudeBot: 'Anthropic training', 'Claude-User': 'Claude browsing for a user',
  PerplexityBot: 'Perplexity answers', 'Google-Extended': 'Google Gemini training (not Google Search)', 'Applebot-Extended': 'Apple AI training', CCBot: 'Common Crawl (used by many AI models)', Bytespider: 'ByteDance / TikTok',
};

export function AiScreen() {
  useTitle('AI search · Ola Voyage admin');
  const a = useSection('ai');
  const r = useSection('robots');
  if (a.loadError) return <Err msg={a.loadError} />;
  if (!a.draft || !r.draft) return <Loading />;
  return (
    <>
      <H1>AI search (GEO / AEO)</H1>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="llms.txt" right={a.bar}>
          <Toggle on={a.draft.enabled} onChange={(v) => a.setDraft({ ...a.draft!, enabled: v })} label={<>Publish <a href="/llms.txt" target="_blank" rel="noreferrer">/llms.txt</a>: a plain summary for AI assistants</>} />
          <Field label="Who Ola Voyage is (top of the file)" count={a.draft.llmsIntro.length} max={2000}><TextArea rows={5} value={a.draft.llmsIntro} onChange={(e) => a.setDraft({ ...a.draft!, llmsIntro: e.target.value })} /></Field>
          <p className="m-0 text-xs text-muted">The list of tours, packages, routes and prices is added automatically from live data.</p>
        </Card>
        <Card title="AI crawlers" right={r.bar}>
          <p className="m-0 mb-3 text-sm text-muted">Allowed crawlers can read the site so AI assistants can recommend Ola Voyage. Blocking one adds a rule to robots.txt.</p>
          {AI_BOTS.map((b) => (
            <Toggle key={b} on={r.draft!.aiBots[b] !== false} onChange={(v) => r.setDraft({ ...r.draft!, aiBots: { ...r.draft!.aiBots, [b]: v } })} label={<span><b>{b}</b> <span className="text-muted">· {BOT_INFO[b]}</span></span>} />
          ))}
        </Card>
        <Card title="What AI answers use" className="lg:col-span-2">
          <ul className="m-0 flex flex-col gap-1 pl-5 text-sm">
            <li>Business information from <Link to="/admin/global">Global settings</Link> (structured data on every page).</li>
            <li>FAQs for each activity: added in ClickUrTrip on the activity (they appear on its page and in its structured data).</li>
            <li>Clear page titles and descriptions from <Link to="/admin/pages">Pages</Link>.</li>
            <li>Author profiles and articles come with the blog (phase 3).</li>
          </ul>
        </Card>
      </div>
    </>
  );
}

// ---------- Leads ----------

type Lead = { id: number; at: string; kind: string; ref: string; email: string; value: number; source: string; medium: string; campaign: string; landing: string; device: string; clickId: string; first: Record<string, string> | null; last: Record<string, string> | null };

export function LeadsScreen() {
  useTitle('Leads · Ola Voyage admin');
  const [days, setDays] = useState(30);
  const { data, error } = useAdmin<Lead[]>('leads_list', { days }, [days]);
  const [open, setOpen] = useState<number | null>(null);
  const bySource = useMemo(() => {
    const m = new Map<string, { n: number; v: number }>();
    for (const l of data ?? []) {
      const k = `${l.source || 'unknown'} / ${l.medium || '—'}`;
      const x = m.get(k) ?? { n: 0, v: 0 };
      m.set(k, { n: x.n + 1, v: x.v + (l.value || 0) });
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [data]);
  if (error) return <Err msg={error} />;
  return (
    <>
      <H1 right={<select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]"><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>}>Leads</H1>
      <p className="m-0 text-sm text-muted">Applications started and chats handed to the team, with where each visitor came from (last touch; first touch in details).</p>
      {!data ? <Loading /> : (
        <>
          <Card title="By source / medium">
            {bySource.length === 0 ? <p className="m-0 text-sm text-muted">No leads yet.</p> : bySource.map(([k, v]) => (
              <div key={k} className="flex justify-between border-t border-line-soft py-2 text-[13px] first:border-0"><span>{k}</span><span className="text-muted">{v.n} lead{v.n === 1 ? '' : 's'} · ₹{Math.round(v.v).toLocaleString('en-IN')}</span></div>
            ))}
          </Card>
          <Card className="p-0 sm:p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-muted"><th className="px-4 py-2.5">When</th><th className="px-2 py-2.5">Type</th><th className="hidden px-2 py-2.5 md:table-cell">Email</th><th className="px-2 py-2.5">Source</th><th className="hidden px-2 py-2.5 md:table-cell">Campaign</th><th className="px-2 py-2.5">Value</th></tr></thead>
              <tbody>
                {data.map((l) => (
                  <Fragment key={l.id}>
                    <tr className="cursor-pointer border-t border-line-soft hover:bg-paper" onClick={() => setOpen(open === l.id ? null : l.id)}>
                      <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(l.at)}</td>
                      <td className="px-2 py-2.5">{l.kind === 'application' ? 'Application' : 'Chat'}</td>
                      <td className="hidden px-2 py-2.5 md:table-cell">{l.email}</td>
                      <td className="px-2 py-2.5">{l.source || 'unknown'}{l.medium ? ` / ${l.medium}` : ''}{l.clickId && <span className="ml-1 text-[11px] text-muted">{l.clickId}</span>}</td>
                      <td className="hidden px-2 py-2.5 md:table-cell">{l.campaign || '—'}</td>
                      <td className="px-2 py-2.5">{l.value ? `₹${Math.round(l.value).toLocaleString('en-IN')}` : '—'}</td>
                    </tr>
                    {open === l.id && (
                      <tr className="bg-paper">
                        <td colSpan={6} className="px-4 py-3">
                          <div className="grid gap-3 md:grid-cols-2">
                            {(['last', 'first'] as const).map((k) => (
                              <div key={k}>
                                <p className="m-0 mb-1 text-xs font-bold text-muted uppercase">{k} touch</p>
                                <pre className="m-0 overflow-auto text-[11.5px] whitespace-pre-wrap">{l[k] ? Object.entries(l[k]!).map(([a, b]) => `${a}: ${b}`).join('\n') : '—'}</pre>
                              </div>
                            ))}
                          </div>
                          <p className="m-0 mt-2 text-xs text-muted">Reference: {l.ref}</p>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </>
  );
}

// ---------- History ----------

export function HistoryScreen() {
  useTitle('History · Ola Voyage admin');
  const { data, error, reload } = useAdmin<HistoryRow[]>('history_list');
  const [err, setErr] = useState('');
  if (error) return <Err msg={error} />;
  if (!data) return <Loading />;
  const undo = async (id: number) => {
    if (!confirm('Put this back to how it was before this change?')) return;
    setErr('');
    try {
      await adminApi('history_undo', { id });
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not undo.');
    }
  };
  return (
    <>
      <H1>History</H1>
      <Err msg={err} />
      <Card className="p-0 sm:p-0">
        <table className="w-full text-[13px]">
          <tbody>
            {data.length === 0 && <tr><td className="px-4 py-4 text-muted">No changes yet.</td></tr>}
            {data.map((h) => (
              <tr key={h.id} className="border-t border-line-soft first:border-0">
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">{fmtDate(h.at)}</td>
                <td className="px-2 py-2.5">{h.summary}</td>
                <td className="hidden px-2 py-2.5 text-muted md:table-cell">{h.email}</td>
                <td className="px-4 py-2.5 text-right">{h.canUndo && ['settings', 'page', 'redirect'].includes(h.kind) && <button type="button" className="font-semibold text-green" onClick={() => void undo(h.id)}>Undo</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

// ---------- Users (owner only) ----------

type U = { email: string; role: 'owner' | 'marketing'; name: string | null; active: number; lastLogin: string | null };

export function UsersScreen({ me }: { me: Me }) {
  useTitle('Users · Ola Voyage admin');
  const { data, error, reload } = useAdmin<U[]>('users_list');
  const [form, setForm] = useState({ email: '', role: 'marketing', name: '' });
  const [err, setErr] = useState('');
  const call = async (name: string, body: object) => {
    setErr('');
    try {
      await adminApi(name, body);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save.');
    }
  };
  if (error) return <Err msg={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <H1>Users</H1>
      <Card title="Add a team member">
        <div className="grid gap-3 md:grid-cols-[1fr_1fr_180px_auto] md:items-end">
          <Field label="Email"><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Role">
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]">
              <option value="marketing">Marketing (SEO and tracking)</option>
              <option value="owner">Owner (everything)</option>
            </select>
          </Field>
          <div className="mb-4"><Btn onClick={() => void call('user_save', { ...form, active: true }).then(() => setForm({ email: '', role: 'marketing', name: '' }))} disabled={!form.email}>Add</Btn></div>
        </div>
        <Err msg={err} />
      </Card>
      <Card className="p-0 sm:p-0">
        <table className="w-full text-[13px]">
          <thead><tr className="text-left text-muted"><th className="px-4 py-2.5">Email</th><th className="px-2 py-2.5">Role</th><th className="px-2 py-2.5">Last sign-in</th><th /></tr></thead>
          <tbody>
            {data.map((u) => (
              <tr key={u.email} className="border-t border-line-soft">
                <td className="px-4 py-2.5">{u.email}{u.name ? <span className="text-muted"> · {u.name}</span> : null}{!u.active && <span className="ml-1.5"><Pill tone="off">Disabled</Pill></span>}</td>
                <td className="px-2 py-2.5">{u.role === 'owner' ? 'Owner' : 'Marketing'}</td>
                <td className="px-2 py-2.5 text-muted">{u.lastLogin ? fmtDate(u.lastLogin) : 'Never'}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  {u.email !== me.email && (
                    <>
                      <button type="button" className="mr-3 font-semibold text-green" onClick={() => void call('user_save', { email: u.email, role: u.role, name: u.name ?? '', active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</button>
                      <button type="button" className="text-[#B42318]" onClick={() => confirm(`Remove ${u.email}?`) && void call('user_delete', { email: u.email })}>Remove</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <LiveSetup />
    </>
  );
}

/** Owner-only, one-off: prepares ClickUrTrip LIVE for the website. */
function LiveSetup() {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const [msg, setMsg] = useState('');
  const run = async () => {
    if (!confirm('Run the Ola Voyage setup on ClickUrTrip LIVE? It ticks the OlaVoyage.ae channel on active products and online transfer rates, and fills website prices. It runs in the background for a few minutes.')) return;
    setState('busy');
    setMsg('');
    try {
      await adminApi('live_setup', {});
      setState('done');
      setMsg('Started. ClickUrTrip is now updating products and transfer rates in the background (a few minutes).');
    } catch (e) {
      setState('idle');
      setMsg(e instanceof Error ? e.message : 'Could not start.');
    }
  };
  return (
    <Card title="ClickUrTrip live setup (one-off)">
      <p className="m-0 mb-3 text-sm text-muted">Ticks the OlaVoyage.ae selling channel on active products and on transfer rates marked Online in ClickUrTrip live, and fills website prices, so they can appear on olavoyage.ae. Only fills what is still empty, so it is safe to run again.</p>
      <Btn onClick={() => void run()} disabled={state !== 'idle'}>{state === 'busy' ? 'Starting…' : state === 'done' ? 'Started' : 'Prepare live ClickUrTrip'}</Btn>
      {msg && <p className="m-0 mt-3 text-sm">{msg}</p>}
    </Card>
  );
}

export { DEFAULTS };

// ---------- Chats (website assistant) ----------

type ChatRow = { id: number; at: string; sid: string; page: string; question: string; reply: string; tools: string; error: string; ms: number };
type Enquiry = { id: number; at: string; kind: string; name: string; company: string; email: string; phone: string; country: string; details: string };

export function ChatsScreen() {
  useTitle('Chats · Ola Voyage admin');
  const [days, setDays] = useState(7);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const { data, error } = useAdmin<{ log: ChatRow[]; enquiries: Enquiry[] }>('chat_logs', { days }, [days]);
  const convos = useMemo(() => {
    const m = new Map<string, ChatRow[]>();
    for (const r of [...(data?.log ?? [])].reverse()) {
      const k = r.sid || `#${r.id}`;
      m.set(k, [...(m.get(k) ?? []), r]);
    }
    return [...m.entries()].reverse().filter(([, rows]) => !onlyErrors || rows.some((r) => r.error));
  }, [data, onlyErrors]);
  if (error) return <Err msg={error} />;
  return (
    <>
      <H1 right={<select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]"><option value={1}>Today</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>}>Chats</H1>
      <p className="m-0 text-sm text-muted">Every conversation with the website assistant, what it looked up, and the enquiries it collected. Use this to spot wrong answers.</p>
      {!data ? <Loading /> : (
        <>
          <Card title={`Enquiries (${data.enquiries.length})`}>
            {data.enquiries.length === 0 ? <p className="m-0 text-sm text-muted">No enquiries yet.</p> : data.enquiries.map((e) => (
              <div key={e.id} className="border-t border-line-soft py-2.5 text-[13px] first:border-0">
                <div className="flex flex-wrap justify-between gap-2"><b>{e.kind.toUpperCase()} · {e.name}{e.company ? ` (${e.company})` : ''}</b><span className="text-muted">{fmtDate(e.at)}</span></div>
                <div className="text-muted">{[e.email, e.phone, e.country].filter(Boolean).join(' · ')}</div>
                <div className="mt-1 whitespace-pre-wrap">{e.details}</div>
              </div>
            ))}
          </Card>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Only conversations with errors</label>
          {convos.length === 0 && <p className="m-0 text-sm text-muted">No chats yet.</p>}
          {convos.map(([k, rows]) => (
            <Card key={k} title={`${fmtDate(rows[0].at)} · ${rows.length} message${rows.length === 1 ? '' : 's'} · started on ${rows[0].page || '—'}`}>
              <div className="space-y-3 text-[13px]">
                {rows.map((r) => (
                  <div key={r.id} className="space-y-1.5">
                    <div className="ml-auto w-fit max-w-[85%] rounded-2xl bg-char px-3 py-2 text-white">{r.question}</div>
                    <div className="max-w-[85%] rounded-2xl bg-soft px-3 py-2 whitespace-pre-wrap">{r.reply}</div>
                    {(r.tools || r.error) && (
                      <details className="text-[11.5px] text-muted">
                        <summary className="cursor-pointer">{r.error ? <span className="font-semibold text-red-700">Error</span> : 'Looked up'} · {(r.ms / 1000).toFixed(1)}s</summary>
                        <pre className="m-0 overflow-auto whitespace-pre-wrap">{[r.tools, r.error].filter(Boolean).join('\n')}</pre>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </>
      )}
    </>
  );
}

// ---------- Reviews (guest reviews of products, from My bookings) ----------
type AdminReview = { id: string; name: string; country?: string; rating: number; title?: string; text: string; travelDate: string; at: string; product?: string; reply?: string; status: string; bookingId: string; kind: string; path: string };

export function ReviewsScreen() {
  useTitle('Reviews · Ola Voyage admin');
  const [status, setStatus] = useState('');
  const [tick, setTick] = useState(0);
  const { data, error } = useAdmin<AdminReview[]>('reviews_list', { status }, [status, tick]);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const save = async (id: string, p: { status?: string; reply?: string }) => {
    setErr('');
    await adminApi('review_save', { id, ...p }).then(() => setTick((t) => t + 1)).catch((e: Error) => setErr(e.message));
  };
  if (error) return <Err msg={error} />;
  return (
    <>
      <H1 right={<select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]"><option value="">All</option><option value="published">Published</option><option value="hidden">Hidden</option></select>}>Reviews</H1>
      <p className="m-0 text-sm text-muted">Reviews from guests who booked (posted from My bookings after the trip). They show on the product page at once. Hide one only if it breaks the rules (abuse, personal data, not about the trip); hiding honest bad reviews misleads guests.</p>
      {err && <Err msg={err} />}
      {!data ? <Loading /> : data.length === 0 ? <Card><p className="m-0 text-sm text-muted">No reviews yet.</p></Card> : data.map((r) => (
        <Card key={r.id} title={<span>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)} · {r.product ?? r.path}</span>} right={<span className="text-xs text-muted">{r.status === 'hidden' ? 'Hidden' : 'Published'}</span>}>
          {r.title && <b className="block">{r.title}</b>}
          <p className="m-0 whitespace-pre-line text-[14px]">{r.text}</p>
          <p className="mt-2 mb-0 text-xs text-muted">{r.name}{r.country ? ` · ${r.country}` : ''} · travelled {r.travelDate} · posted {r.at} · booking {r.bookingId} · <a href={r.kind === 'transfer' ? '/transfers' : r.path} target="_blank" rel="noreferrer" className="underline">page</a></p>
          <div className="mt-3 flex flex-col gap-2">
            <textarea rows={2} placeholder="Public reply from Ola Voyage (optional)" value={reply[r.id] ?? r.reply ?? ''} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} className="rounded-[10px] border-[1.5px] border-line-strong p-2 text-[14px]" />
            <div className="flex gap-2">
              <button type="button" onClick={() => void save(r.id, { reply: reply[r.id] ?? r.reply ?? '' })} className="rounded-[10px] bg-char px-3 py-1.5 text-[13px] font-semibold text-white">Save reply</button>
              <button type="button" onClick={() => void save(r.id, { status: r.status === 'hidden' ? 'published' : 'hidden' })} className="rounded-[10px] border-[1.5px] border-line-strong px-3 py-1.5 text-[13px] font-semibold">{r.status === 'hidden' ? 'Show again' : 'Hide'}</button>
            </div>
          </div>
        </Card>
      ))}
    </>
  );
}

// ---------- Partners (BnB partner sales and payouts) ----------
type AdminSale = PartnerSaleView;

export function PartnersScreen({ me }: { me: Me }) {
  useTitle('Partners · Ola Voyage admin');
  const [tick, setTick] = useState(0);
  const { data, error } = useAdmin<{ sales: AdminSale[]; totals: PartnerTotals }>('partner_sales', {}, [tick]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  if (error) return <Err msg={error} />;
  const sales = (data?.sales ?? []).filter((s) => !filter || s.status === filter);
  const chosen = Object.keys(pick).filter((k) => pick[k]);
  const chosenSum = (data?.sales ?? []).filter((s) => pick[s.bookingId]).reduce((a, s) => a + s.commission, 0);
  const payout = async () => {
    setErr('');
    await adminApi('partner_payout', { bookingIds: chosen, ref }).then(() => { setPick({}); setRef(''); setTick((t) => t + 1); }).catch((e: Error) => setErr(e.message));
  };
  const aed = (n: number) => `AED ${n.toFixed(2)}`;
  return (
    <>
      <H1 right={<select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-[10px] border-[1.5px] border-line-strong bg-white px-3 py-2 text-[14px]"><option value="">All</option><option value="earned">Earned (to pay)</option><option value="upcoming">Trip upcoming</option><option value="paid_out">Paid out</option><option value="awaiting_payment">Not paid yet</option><option value="cancelled">Cancelled</option></select>}>Partners</H1>
      <p className="m-0 text-sm text-muted">Bookings that came from a BnB partner's link or code. The partner earns once the guest has paid and the trip is over. Pay the partner, then tick their earned bookings and mark them paid out with your payment reference. Partners see this in their partner area (olavoyage.ae/partner).</p>
      {err && <Err msg={err} />}
      {data && <p className="m-0 text-sm">To pay now: <b>{aed(data.totals.earned)}</b> · upcoming {aed(data.totals.upcoming)} · paid out {aed(data.totals.paidOut)}</p>}
      {!data ? <Loading /> : sales.length === 0 ? <Card><p className="m-0 text-sm text-muted">No partner bookings yet.</p></Card> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead><tr className="text-left text-xs text-muted"><th></th><th>Booking</th><th>Partner</th><th>Guest</th><th>Trip ends</th><th>Via</th><th className="text-right">Paid</th><th className="text-right">Discount</th><th className="text-right">Commission</th><th>Status</th></tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.bookingId} className="border-t border-line">
                    <td>{s.status === 'earned' && me.role === 'owner' && <input type="checkbox" checked={!!pick[s.bookingId]} onChange={(e) => setPick({ ...pick, [s.bookingId]: e.target.checked })} />}</td>
                    <td className="py-1.5 font-semibold">{s.bookingId}</td>
                    <td>{s.partnerName} <span className="text-muted">({s.code})</span></td>
                    <td>{s.guest}</td>
                    <td>{s.lastDate}</td>
                    <td>{s.via}</td>
                    <td className="text-right">{aed(s.total)}</td>
                    <td className="text-right">{aed(s.discount)}</td>
                    <td className="text-right font-semibold">{aed(s.commission)}</td>
                    <td>{s.status.replace('_', ' ')}{s.payoutRef ? ` · ${s.payoutRef}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {me.role === 'owner' && chosen.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm">{chosen.length} booking(s) · {aed(chosenSum)}</span>
              <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Payment reference (bank transfer no.)" className="rounded-[10px] border-[1.5px] border-line-strong px-3 py-1.5 text-[14px]" />
              <button type="button" disabled={!ref.trim()} onClick={() => void payout()} className="rounded-[10px] bg-char px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50">Mark paid out</button>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
