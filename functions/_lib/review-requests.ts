// Daily: email guests whose trip ended in the last 3 days, once per booking, asking for a review.
// Every guest gets it (no filtering by how happy they were), so reviews stay honest.
import type { Booking, BookingItem } from '../../shared/types';
import type { Env } from './env';
import { reviewRequestEmail, sendMail } from './mailer';
import { productKey } from './product-reviews';
import { googleReviews } from './reviews';

const dubaiDate = (offsetDays = 0) => new Date(Date.now() + 4 * 3600e3 + offsetDays * 864e5).toISOString().slice(0, 10);

export async function sendReviewRequests(env: Env): Promise<{ sent: number }> {
  const d = env.ADMIN_DB;
  if (!d) return { sent: 0 };
  await d.prepare('CREATE TABLE IF NOT EXISTS review_requests (booking_id TEXT PRIMARY KEY, at TEXT NOT NULL)').run();
  const today = dubaiDate(), from = dubaiDate(-3);
  const { results } = await d
    .prepare(`SELECT b.data FROM ov_bookings b LEFT JOIN review_requests r ON r.booking_id = b.id
      WHERE r.booking_id IS NULL AND b.status NOT IN ('pending_payment', 'cancelled', 'verifying') AND b.created_at >= ? LIMIT 200`)
    .bind(dubaiDate(-400)).all<{ data: string }>();
  let google: string | undefined;
  let sent = 0;
  for (const row of results) {
    let b: Booking;
    try { b = JSON.parse(row.data) as Booking; } catch { continue; }
    if (b.status === 'cancelled' || !b.lead?.email) continue;
    const live = (b.items as (BookingItem & { url?: string })[]).filter((i) => i.status !== 'cancelled' && i.date);
    if (!live.length) continue;
    const last = live.map((i) => i.date).sort().pop()!;
    if (last >= today || last < from) continue; // trip not over yet, or too long ago
    const titles = live.filter((i) => productKey(i.kind, i.url)).map((i) => i.title);
    if (!titles.length) continue;
    if (google === undefined) google = (await googleReviews(env).catch(() => null))?.writeUrl ?? '';
    // Mark first, so a retry never emails twice.
    await d.prepare('INSERT OR IGNORE INTO review_requests (booking_id, at) VALUES (?, ?)').bind(b.id, new Date().toISOString()).run();
    try {
      await sendMail(env, { email: b.lead.email, name: b.lead.name }, 'How was your trip with Ola Voyage?', reviewRequestEmail(b, titles, google || undefined));
      sent++;
    } catch (e) {
      console.error('review request mail failed', b.id, e);
    }
  }
  return { sent };
}
