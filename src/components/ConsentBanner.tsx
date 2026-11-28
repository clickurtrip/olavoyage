// Cookie consent (UAE PDPL and GDPR for EU visitors; Google Consent Mode v2). Shown only when marketing tags are set up
// in the admin panel and the visitor hasn't chosen yet. Text comes from the admin panel.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { needsConsent, setConsent, trackConfig } from '@/lib/track';

export function ConsentBanner() {
  const [show, setShow] = useState(false);
  const [more, setMore] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(true);
  useEffect(() => {
    setShow(needsConsent());
    const hide = () => setShow(false);
    window.addEventListener('ov-consent', hide);
    return () => window.removeEventListener('ov-consent', hide);
  }, []);
  if (!show) return null;
  const text = trackConfig()?.consent.text ?? '';
  const choose = (a: boolean, m: boolean) => {
    setConsent(a, m);
    setShow(false);
  };
  return (
    <div role="dialog" aria-label="Cookie choices" className="fixed inset-x-3 bottom-3 z-[60] mx-auto max-w-[560px] rounded-2xl border border-line bg-white p-4 shadow-[0_16px_40px_rgba(23,32,28,0.18)] sm:inset-x-auto sm:left-6 sm:bottom-6">
      <p className="m-0 text-[14px] leading-relaxed text-body">
        {text} <Link to="/privacy">Privacy policy</Link>
      </p>
      {more && (
        <div className="mt-3 flex flex-col gap-2 text-[14px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked disabled className="h-4 w-4" /> Needed for the site to work (always on)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="h-4 w-4 accent-green" /> Measuring visits (analytics)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="h-4 w-4 accent-green" /> Ads and offers (marketing)
          </label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => choose(true, true)} className="h-10 rounded-full bg-green px-4 text-sm font-semibold text-white hover:bg-green-dark">
          Accept all
        </button>
        <button type="button" onClick={() => choose(false, false)} className="h-10 rounded-full border-[1.5px] border-line-strong bg-white px-4 text-sm font-semibold text-ink">
          Reject
        </button>
        {more ? (
          <button type="button" onClick={() => choose(analytics, marketing)} className="h-10 rounded-full border-[1.5px] border-green bg-white px-4 text-sm font-semibold text-green">
            Save choices
          </button>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="h-10 px-2 text-sm font-semibold text-muted underline-offset-2 hover:underline">
            Choose
          </button>
        )}
      </div>
    </div>
  );
}
