import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ConsentBanner } from '@/components/ConsentBanner';
import { captureAttribution } from '@/lib/attribution';
import { CartProvider } from '@/lib/cart';
import { CurrencyProvider } from '@/lib/currency';
import { initTracking, pageView } from '@/lib/track';
import Activity from '@/pages/Activity';
import { BookingPage, BookingsList, PaymentReturn } from '@/pages/Bookings';
import { PartnerPage } from '@/pages/Partner';
import { InvoiceDoc, VoucherDoc } from '@/pages/Documents';
import Checkout, { CartPage } from '@/pages/Checkout';
import Home from '@/pages/Home';
import { About, CancellationPolicy, Contact, NotFound, Privacy, Terms } from '@/pages/InfoPages';
import { PackagePage, PackagesList } from '@/pages/Packages';
import ThingsToDo from '@/pages/ThingsToDo';
import Transfers from '@/pages/Transfers';

// Admin panel (olavoyage.ae/admin): its own bundle, loaded only there.
const Admin = lazy(() => import('@/admin/AdminApp'));

/** Site-wide extras: tracking, page views, consent banner, scroll to top (not on /admin). */
function SiteExtras() {
  const { pathname, search } = useLocation();
  const admin = pathname === '/admin' || pathname.startsWith('/admin/');
  useEffect(() => {
    if (admin) return;
    captureAttribution();
    initTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!admin) pageView(pathname + search);
  }, [pathname, search, admin]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  if (admin) return null;
  return (
    <div className="print:hidden">
      <ConsentBanner />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <CurrencyProvider>
        <CartProvider>
          <Routes>
            <Route path="/admin/*" element={<Suspense fallback={<p style={{ padding: 24 }}>Loading admin…</p>}><Admin /></Suspense>} />
            <Route path="/" element={<Home />} />
            <Route path="/things-to-do" element={<ThingsToDo />} />
            <Route path="/things-to-do/:city" element={<ThingsToDo />} />
            <Route path="/things-to-do/:city/:slug" element={<Activity />} />
            <Route path="/transfers" element={<Transfers />} />
            <Route path="/transfers/:route" element={<Transfers />} />
            <Route path="/holiday-packages" element={<PackagesList />} />
            <Route path="/holiday-packages/:slug" element={<PackagePage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/payment/return" element={<PaymentReturn />} />
            <Route path="/bookings" element={<BookingsList />} />
            <Route path="/partner" element={<PartnerPage />} />
            <Route path="/bookings/:id" element={<BookingPage />} />
            <Route path="/bookings/:id/voucher" element={<VoucherDoc />} />
            <Route path="/bookings/:id/invoice" element={<InvoiceDoc />} />
            <Route path="/login" element={<Navigate to="/bookings" replace />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/cancellation-policy" element={<CancellationPolicy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          <SiteExtras />
        </CartProvider>
      </CurrencyProvider>
    </BrowserRouter>
  );
}
