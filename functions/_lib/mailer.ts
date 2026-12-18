// Sends Ola Voyage emails through ZeptoMail's API, as Ola Voyage (never a ClickUrTrip sender).
import type { Booking } from '../../shared/types';
import type { Env } from './env';

const SITE = 'https://olavoyage.ae';
const LOGO = `${SITE}/images/logo.png`;
const GREEN = '#B0CB21';
const INK = '#1D2320';

export class MailError extends Error {
  readonly code: string;
  constructor(code: string) {
    super("We couldn't send the email. Please try again in a minute.");
    this.code = code;
  }
}

export async function sendMail(env: Env, to: { email: string; name?: string }, subject: string, html: string) {
  if (!env.ZEPTOMAIL_TOKEN) throw new Error('Email is not set up yet.');
  const token = env.ZEPTOMAIL_TOKEN.startsWith('Zoho-enczapikey') ? env.ZEPTOMAIL_TOKEN : `Zoho-enczapikey ${env.ZEPTOMAIL_TOKEN}`;
  const res = await fetch(env.ZEPTOMAIL_API_URL || 'https://cpaas.zoho.in/v1.1/email', {
    method: 'POST',
    headers: { authorization: token, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      from: { address: env.MAIL_FROM || 'noreply@olavoyage.ae', name: env.MAIL_FROM_NAME || 'Ola Voyage' },
      to: [{ email_address: { address: to.email, name: to.name || to.email } }],
      subject,
      htmlbody: html,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    console.error('ZeptoMail error', res.status, body);
    // ZeptoMail's own error code (e.g. TM_3201 = sender domain not verified) helps fix the setup; it holds no private data.
    const code = /"code"\s*:\s*"([A-Z]+_\d+)"/.exec(body)?.[1] ?? `http_${res.status}`;
    throw new MailError(code);
  }
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const shell = (inner: string) => `<!doctype html><html><body style="margin:0;background:#F5F7F3;font-family:Inter,Arial,sans-serif;color:${INK}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F7F3;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="padding-bottom:20px"><img src="${LOGO}" alt="Ola Voyage" width="160" height="44" style="display:block;border:0;width:160px;height:auto"></td></tr>
${inner}
</table>
<p style="font-size:12px;color:#78817C;margin:16px 0 0">Ola Voyage Tourism LLC SOC · Dubai · <a href="${SITE}" style="color:#78817C">olavoyage.ae</a></p>
</td></tr></table></body></html>`;

/** Login code email. */
export function otpEmail(code: string, name?: string) {
  const hi = name ? `Hi ${esc(name)},` : 'Hi,';
  return shell(`<tr><td style="font-size:16px;line-height:1.6;padding-bottom:16px">${hi}<br>Here is your Ola Voyage login code:</td></tr>
<tr><td style="font-size:36px;font-weight:800;letter-spacing:8px;padding:12px 0 20px">${esc(code)}</td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:#4B5450">It works for 10 minutes. If you didn't ask for it, you can ignore this email.</td></tr>`);
}

export const money = (amount: number, currency: string) =>
  `${currency} ${amount.toLocaleString('en', { minimumFractionDigits: currency === 'INR' || currency === 'KES' ? 0 : 2, maximumFractionDigits: 2 })}`;
export const longDate = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
};

/** Sent once, when the payment is confirmed. */
export function bookingEmail(b: Booking, name?: string) {
  const rows = b.items
    .map(
      (i) => `<tr><td style="padding:12px 0;border-bottom:1px solid #E4E8E0">
<div style="font-weight:700;font-size:15px">${esc(i.title)}</div>
<div style="font-size:13px;color:#4B5450">${esc(longDate(i.date))}${i.time ? ` · ${esc(i.time)}` : ''} · ${esc(i.summary)}</div>
<div style="font-size:12px;margin-top:4px;color:${i.status === 'confirmed' ? '#5F6F10' : '#A15C00'}">${i.status === 'confirmed' ? 'Confirmed' : 'Being confirmed by our team (within 24 hours)'}</div>
</td><td align="right" style="padding:12px 0;border-bottom:1px solid #E4E8E0;font-weight:700;white-space:nowrap">${esc(money(i.price.amount, i.price.currency))}</td></tr>`,
    )
    .join('');
  return shell(`<tr><td style="font-size:16px;line-height:1.6;padding-bottom:8px">${name ? `Hi ${esc(name.split(' ')[0])},` : 'Hi,'}</td></tr>
<tr><td style="font-size:22px;font-weight:800;padding-bottom:6px">Your booking ${esc(b.id)} is confirmed</td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:#4B5450;padding-bottom:16px">Thank you for booking with Ola Voyage. Your vouchers are ready in My bookings. Driver details are sent 12 hours before each pickup.</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}
${b.discount ? `<tr><td style="padding-top:12px">Partner discount${b.partner ? ` (${esc(b.partner.code)})` : ''}</td><td align="right" style="padding-top:12px">− ${esc(money(b.discount.amount, b.discount.currency))}</td></tr>` : ''}
<tr><td style="padding-top:12px;font-weight:800">Total paid</td><td align="right" style="padding-top:12px;font-weight:800">${esc(money(b.total.amount, b.total.currency))}</td></tr></table></td></tr>
<tr><td style="padding-top:24px"><a href="${SITE}/bookings/${encodeURIComponent(b.id)}/voucher" style="display:inline-block;background:${GREEN};color:#1F2500;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:12px">View vouchers</a> &nbsp; <a href="${SITE}/bookings/${encodeURIComponent(b.id)}/invoice" style="color:#1F2500;font-weight:700">Invoice</a></td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#4B5450;padding-top:20px">Need help? Reply to this email, or chat with us on olavoyage.ae, any time.</td></tr>`);
}

/** Internal alert to the operations team for a new paid booking: everything needed to fulfil it, plus a checklist. */
export function opsEmail(b: Booking, email: string) {
  const td = 'style="padding:6px 10px;border-bottom:1px solid #E6E9E4;vertical-align:top;font-size:13px"';
  const items = b.items.map((i, n) => `<tr><td ${td}>${n + 1}</td><td ${td}><b>${esc(i.title)}</b><br>${esc(i.summary)}</td><td ${td}>${esc(i.date)}${i.time ? `<br>${esc(i.time)}` : ''}</td><td ${td}>${esc(i.voucher?.pickupPlace ?? '')}</td><td ${td}>${esc(i.status)}</td><td ${td} align="right">${esc(i.price.currency)} ${i.price.amount.toFixed(2)}</td></tr>`).join('');
  const p = b.payment;
  return `<div style="font-family:Arial,sans-serif;color:${INK};max-width:760px">
<h2 style="margin:0 0 4px">New paid booking ${esc(b.id)}</h2>
<p style="margin:0 0 14px;color:#4B5450">Booked on olavoyage.ae. The file is already in ClickUrTrip under ${esc(b.id)}.</p>
<table cellpadding="0" cellspacing="0" style="font-size:13px;margin-bottom:14px">
<tr><td style="padding:2px 12px 2px 0;color:#78817C">Lead guest</td><td><b>${esc(b.lead.name)}</b></td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#78817C">Email</td><td>${esc(b.lead.email || email)}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#78817C">Mobile</td><td>${esc(b.lead.mobile ?? '')}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#78817C">Paid</td><td><b>${esc(b.total.currency)} ${(p?.amount ?? b.total.amount).toFixed(2)}</b>${p ? ` by ${esc(p.method)} · Nomod ref ${esc(p.id)}` : ''}</td></tr>
<tr><td style="padding:2px 12px 2px 0;color:#78817C">Service dates</td><td>${esc(b.firstDate)}${b.lastDate !== b.firstDate ? ` to ${esc(b.lastDate)}` : ''}</td></tr>
</table>
<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;margin-bottom:16px">
<tr style="background:#F2F4EF;font-size:12px"><th align="left" style="padding:6px 10px">#</th><th align="left" style="padding:6px 10px">Service</th><th align="left" style="padding:6px 10px">Date / time</th><th align="left" style="padding:6px 10px">Pickup</th><th align="left" style="padding:6px 10px">Status</th><th align="right" style="padding:6px 10px">Amount</th></tr>
${items}
</table>
<div style="background:#FFF6E0;border-radius:10px;padding:12px 16px;font-size:13px">
<b>To do</b>
<ol style="margin:6px 0 0 18px;padding:0">
<li>Open file ${esc(b.id)} in ClickUrTrip and check the services, date, time and pax.</li>
<li>Book with the supplier and confirm availability. If anything is not possible, contact the guest the same day.</li>
<li>Assign the driver and car for every pickup, and add driver details at least 12 hours before.</li>
<li>Upload tickets / supplier vouchers to the file.</li>
<li>Reply to this email with "done" so the team knows it is handled.</li>
</ol></div>
<p style="font-size:12px;color:#78817C;margin-top:14px">Guest vouchers: ${SITE}/bookings/${encodeURIComponent(b.id)}/voucher (the guest must be logged in). Change who gets these alerts in Admin → Global settings → Company details.</p>
</div>`;
}

/** Sent once, the day after the trip: asks every guest (good or bad trip) to review, on our site and on Google. */
export function reviewRequestEmail(b: Booking, titles: string[], googleUrl?: string) {
  const name = b.lead?.name?.split(' ')[0];
  const list = titles.map((t) => `<li style="margin:4px 0">${esc(t)}</li>`).join('');
  return shell(`<tr><td style="font-size:16px;line-height:1.6;padding-bottom:8px">${name ? `Hi ${esc(name)},` : 'Hi,'}</td></tr>
<tr><td style="font-size:22px;font-weight:800;padding-bottom:6px">How was your trip?</td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:#4B5450;padding-bottom:8px">We hope you enjoyed it. Whether it went well or not, an honest review takes a minute and helps other travellers choose. It also tells our team what to keep and what to fix.</td></tr>
<tr><td style="font-size:14px;line-height:1.6"><ul style="margin:0 0 8px;padding-left:20px">${list}</ul></td></tr>
<tr><td style="padding-top:16px"><a href="${SITE}/bookings" style="display:inline-block;background:${GREEN};color:#1F2500;font-weight:700;text-decoration:none;padding:13px 22px;border-radius:12px">Rate your trip</a>${googleUrl ? ` &nbsp; <a href="${esc(googleUrl)}" style="color:#1F2500;font-weight:700">Review us on Google</a>` : ''}</td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#4B5450;padding-top:20px">Booking ${esc(b.id)}. Something not right? Reply to this email and we will help.</td></tr>`);
}
