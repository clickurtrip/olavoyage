// Ola Voyage's public contact details (from the Ola Voyage office record in ClickUrTrip).
// Change them here; they appear in the header, footer, contact page and vouchers.
export const BUSINESS = {
  name: 'Ola Voyage',
  legalName: 'Ola Voyage Tourism LLC',
  address: 'Al Murar, Dubai, United Arab Emirates',
  email: 'info@olavoyage.ae',
  bookingsEmail: 'bookings@olavoyage.ae',
  /** International format, digits only, for wa.me and tel: links. */
  whatsapp: '971567780431',
  phoneDisplay: '+971 56 778 0431',
  hours: 'Every day, 24/7',
};

export const waLink = (text?: string) => `https://wa.me/${BUSINESS.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
