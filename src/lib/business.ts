// Ola Voyage's public contact details (from the Ola Voyage office record in ClickUrTrip).
// Change them here; they appear in the header, footer, contact page and vouchers.
const DEFAULTS = {
  name: 'Ola Voyage',
  legalName: 'Ola Voyage Tourism LLC SOC',
  /** VAT TRN printed on tax invoices. Empty = the invoice is issued as a receipt without a VAT line. */
  trn: '',
  address: 'Al Murar, Dubai, United Arab Emirates',
  email: 'info@olavoyage.ae',
  bookingsEmail: 'bookings@olavoyage.ae',
  hours: 'Every day, 24/7',
};


type Company = { name?: string; legalName?: string; address?: string; trn?: string; email?: string; bookingsEmail?: string; social?: string[] };
// Admin → Global settings → Company details override these (the Worker puts them in window.__OV.company).
const fromAdmin: Company = (typeof window !== 'undefined' && (window as unknown as { __OV?: { company?: Company } }).__OV?.company) || {};
const pick = (v: string | undefined, d: string) => (v && v.trim() ? v.trim() : d);
export const BUSINESS = {
  ...DEFAULTS,
  name: pick(fromAdmin.name, DEFAULTS.name),
  legalName: pick(fromAdmin.legalName, DEFAULTS.legalName),
  address: pick(fromAdmin.address, DEFAULTS.address),
  trn: (fromAdmin.trn ?? DEFAULTS.trn).trim(),
  email: pick(fromAdmin.email, DEFAULTS.email),
  bookingsEmail: pick(fromAdmin.bookingsEmail, DEFAULTS.bookingsEmail),
  /** Admin → Global settings → Social profiles (full https:// links). */
  social: (Array.isArray(fromAdmin.social) ? fromAdmin.social : []).filter((u) => /^https:\/\//i.test(String(u))),
};
