# olavoyage

**olavoyage.ae**: tours, airport transfers and holiday packages in the UAE and Kenya, booked directly by travellers (B2C) and billed by Ola Voyage Tourism LLC.
Read [docs/handoff.md](docs/handoff.md) first, and [docs/bubble-endpoints.md](docs/bubble-endpoints.md) for the Bubble side.

## How it fits together (plain language)

- **The website** (`src/`) is what visitors see: React, Vite and Tailwind.
- **The server layer** (`worker/` and `functions/_lib/`) runs on Cloudflare as a Worker that also serves the website. It answers the website's questions ("price this tour", "create this booking") by asking the ClickUrTrip Bubble app with a private key visitors never see. It also writes each page's SEO details and runs the `/admin` panel.
- **Bubble (ClickUrTrip, Ola Voyage office)** is the only database. Staff keep working there.
- Until each Bubble endpoint exists, the server answers with **sample data** (`functions/_lib/mock.ts`). Sample prices are not real.

## Running it (developers)

```bash
npm install
npm run dev      # http://localhost:5173 with sample data
npm run build    # type-check and build into dist/
npm run cf:dev   # run the built site in Cloudflare's local runtime (http://localhost:8787)
```

Sample mode: the login code is always `123456`; coupon `OLA10` takes 10% off.

## Settings and secrets

Set in **Cloudflare → Workers & Pages → olavoyage → Settings → Variables and Secrets** (locally: `.dev.vars`, see `.dev.vars.example`).

| Name | What it is |
|---|---|
| `BUBBLE_API_BASE` | Bubble workflow API address (test: `https://clickurtrip.com/version-test/api/1.1/wf`) |
| `BUBBLE_API_TOKEN` | Bubble private API key (**secret**) |
| `USE_MOCK` | `1` = sample data. Remove when the Bubble endpoints are ready |
| `SESSION_SECRET` | Long random text that signs the login cookie (**secret**) |
| `CACHE_PURGE_SECRET` | Long random text Bubble sends to `/api/cache_purge` (**secret**) |
| `NOMOD_WEBHOOK_KEY` | Long random text in the Nomod webhook address (**secret**) |
| `ZEPTOMAIL_TOKEN` | ZeptoMail key for the Ola Voyage sender (**secret**) |
| `MAIL_FROM`, `MAIL_FROM_NAME`, `ZEPTOMAIL_API_URL` | Email sender (in `wrangler.toml`) |
| `ADMIN_DB` | D1 database `olavoyage-admin` (binding in `wrangler.toml`) |

The first admin login is `info@olavoyage.ae` (change it in `functions/_lib/admin/store.ts` before the first deploy if needed).

## API endpoints (`/api/<name>`)

Catalogue (cached): `destinations`, `categories`, `activities`, `activity`, `transfer_places`, `transfer_routes`, `packages`, `package`, `rates`.
Live: `activity_quote`, `transfer_search`, `package_quote`, `cart_price`, `otp_send`, `otp_verify`, `logout`, `cache_purge`, `nomod_webhook`.
Logged in: `me`, `booking_create`, `payment_link_create`, `payment_verify`, `bookings_list`, `booking_detail`, `booking_cancel`. Plus `health`.
