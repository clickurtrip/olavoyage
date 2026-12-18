# Ola Voyage ⇄ Bubble: API endpoints spec (`ov_*`)

**For:** whoever builds the Bubble side in ClickUrTrip (`clickurquote`).
**From:** the olavoyage.ae website project (repo `clickurtrip/olavoyage`), 28 Nov 2026.
**Read with:** `docs/handoff.md`.

The website already works end to end on sample data (`functions/_lib/mock.ts` shows exactly what each endpoint must return). Build each workflow on the Bubble **test** version first; when one is ready, add its name to `BUBBLE_LIVE` in `functions/_lib/router.ts` and the site starts using it. Nothing else on the website changes.

## 1. How the site calls Bubble (same as VizaCafe)

- Each endpoint is a **backend (API) workflow** named exactly as below, called as `POST {BASE}/{name}` with a JSON body and `Authorization: Bearer <private key>`. Turn **off** "can be run without authentication". Do **not** enable the Data API.
- **Read inputs with `APIEventParameter`** (the VizaCafe lesson of 21 Nov: `CurrentWorkflowItem` arrives empty).
- Return with **Return data from API**. Returning the whole answer as one text value named `json` (built with `:formatted as JSON-safe`) is fine. "Return data" does not stop a workflow: add **Terminate this workflow** after an early return.
- Errors: HTTP 400 with `{ "message": "<sentence for the traveller>", "code": "<short_code>" }`.
- Dates `YYYY-MM-DD`; money `{ "amount": 145, "currency": "AED" }`, already rounded; prices **include VAT**.
- Logged-in endpoints get `email` (and `user_id`) from the site's signed cookie. **Always check the booking belongs to that email.**
- **Keep WU low:** catalogue answers are cached at Cloudflare (purged by `cache_purge`), so they run rarely. No "Make changes" or logs in read-only endpoints; use constraints, not `:filtered`.

## 2. Money model (decided 27 Nov)

Ola Voyage is its own office in ClickUrTrip (**Ola Voyage Tourism Llc Soc**, own ledger). Unlike VizaCafe there is **no agent layer**:

- The traveller is an **Ola Voyage B2C Customer** (own ledger), created at first login.
- Price = cheapest valid rate for the date → markup record **"OV B2C Default"** (per service type) → offer/coupon → VAT → round.
- One sale, one invoice: **Ola Voyage invoices the traveller** for what they paid. Receipt into Ola Voyage's **Nomod** gateway ledger, plus a **Gateway Charge** row for the fee (same tables as VizaCafe).
- Supplier costs post to Ola Voyage's ledgers as for its B2B files.

## 3. Catalogue (public, cached ~10 min)

| Endpoint | In | Out (see `shared/types.ts`) | Data in ClickUrTrip |
|---|---|---|---|
| `ov_activities_list` ✅ built (test) | – | `{ activities: [...] }` flat: `id, slug, name, city, countryCode, image, duration, from, was, tourType` | Activity with **OV Online** = yes, active, not deleted, OV From Price set |
| `ov_activity_detail` ✅ built (test) | `activity` (Activity id) | `{ activities: [ one ] }`: list fields + `description, gallery[], childAge, infantAge, childAllowed, infantAllowed, minPax, maxPax, slot, operationalFrom, operationalTill, faqs[{q,a}], rates[]` (each rate: `id, optionId, option, transfer, adult, child, was, private, inclusions[], exclusions[], slots[], cancelDays, cancelPolicy, validFrom, validTo, minPax, maxPax, note`) | Activity + its current Activity Rates (active, Valid To in the future, OV Adult AED set) |
| `ov_transfer_places` | – | `{ places: Place[] }` | Location / Area used by Transfers (airports get `code`: DXB, DWC, AUH, NBO) |
| `ov_transfer_routes` | – | `{ routes: TransferRoute[] }` | Popular Transfers (one SEO page each). `slug` must stay stable |
| `ov_packages_list` | `country?` | `{ packages: PackageCard[] }` | Tour Package with Status = **Published** |
| `ov_package_detail` | `slug` | `{ package: PackageDetail }` | Tour Package + Tour Itinerary + Inclusions & Exclusions + gallery; price from Package Rate Cache |
| `ov_rates` | – | `Rates` (`base: "AED"`, rates for USD, EUR, GBP, INR, KES, SAR) | Exchange Rate table (display only) |

**Getting there: ticket only / shared (SIC) / private (PVT) (built 29 Nov, test version)**
- ClickUrTrip's model is kept as is: the Activity Rate is the ticket; transfers are the Transfer Rates linked to the rate ("Tour Transfer Rates"). Only linked transfers are offered, for the guest's pickup area (Pick Up Area List) and date. Tours (Tour Type "Tour") are always sold with a transfer; other types can also be booked as ticket only.
- `ov-refresh-activity-price` also stores B2C prices on the linked transfer rates (OV Adult / Child AED for SIC, OV Unit AED per car for PVT, same formula) and the activity's **OV SIC From AED** / **OV PVT Car From AED** for the list page.
- Activities whose rate has **no** linked transfers (attractions) get transfers by location, the same search ClickUrTrip's "Activity Transfer Rate" step uses: Pick Up Area List contains the guest's area, Drop Area List contains the activity's **Area**, Trip Type RT, Service Type matching the Tour Type (Attraction/Tour), active, valid. So every online activity needs its Area filled in.
- `ov_activity_transfers` (`activity`) returns each rate's linked transfers, plus `searched` (the location matches) and `searchedAreas`; it also returns (type, pickup area ids, validity, prices, max hours, SIC min/max pax, cars with seats) and the pickup areas with names. Private: the site picks the smallest allowed car (Activity's Vehicles Allowed) that fits the group, else several of the largest.
- Trigger **"ov transfer rate changed - refresh linked activities"** re-prices activities whose rates link a transfer rate when its costs, min selling, validity or active change.

**How activities work (built 28 Nov, test version)**
- The website works out destinations (grouped by City), categories (from the name), options (one per Activity Option, one way-to-get-there per rate's Transfer Type) and the live quote itself, from those two cached answers. So there is no `ov_destinations` or `ov_activity_quote` workflow: Bubble only runs when the cache is empty (every 10 min at most) or after a purge. Bubble still re-prices everything in `ov_booking_create`.
- Selling prices are stored on each rate by **`ov-refresh-activity-price`** (param `activity`): OV Adult AED = max(Purchase Adult × 1.27, Min Selling Adult), OV Child AED the same with Purchase/Min Selling Child, OV Was Adult AED with × 1.30, all rounded to 2. It then writes the activity's OV From / Was Price (cheapest current rate) and sets the activity's Slug from its name when empty. VAT is included in these prices.
- **Data trigger "ov activity rate changed - refresh activity price"** runs it whenever a rate of an OV Online activity changes Purchase, Min Selling, Valid To, Active, Delete or Activity (not when only the OV fields change, so it can't loop).
- **`ov-refresh-all-activities`** runs it for every OV Online activity (run once after ticking new products, and once on live after deploying).
- To put a product online: tick **OV Online** on the Activity, set **OV Duration** (e.g. "6 h", "Full day"), make sure it has a current rate, then run `ov-refresh-all-activities` (or edit any rate).
- Dates in rates are stored at midnight India time; the site reads them as calendar dates.

**Notes**
- Today Bubble has only two Tour Packages (both Draft, no photos) and the four Kenya activities have no photos. They need content before launch.
- `slug`s are page addresses: never change one without adding a redirect in `/admin`.
- Ratings/reviews: only send them when they are real (from the Activity's Reviews). Leave empty otherwise; the site hides them.

## 4. Prices and availability (public, live)

### `ov_activity_quote`
**In:** `activityId`, `optionId`, `transferId` (`none` / `shared` / `private` or the Transfer Type id), `date`, `adults`, `children`, `infants`.
**Out:** `ActivityQuote`: `available`, `note` (why not), `slots[]` (`time`, `left`, `soldOut`) when the option is timed, `lines[]`, `total`, `wasTotal`, `freeCancelUntil`, `freeCancelHours` (e.g. 24), `country` (`AE`/`KE`).
Times are shown to travellers in the tour's own local time, labelled ("15:00 Dubai time", "Kenya time"). Booking items also carry `country` for this.
Rules: closed weekdays and operational dates from the Activity; min/max pax; child/infant ages; private transfer per vehicle (`seats`); Rayna-linked tours: slots from Rayna (decision pending: live or "on request").

### `ov_transfer_search`
**In:** `mode` (`airport` / `local` / `intercity` / `hourly`), `from`, `to` (place ids; `to` = `from` for hourly), `date`, `time`, `pax`, `bags` (large), `handBags` (cabin), `childSeats`, `hours` (hourly: 5 = half day, 10 = full day), `returnDate`, `returnTime` (optional, not for hourly).
**Rules:** airport = exactly one end is an airport; local = same city, no airport; intercity = different cities; hourly = ClickUrTrip's disposal rates (`auto-quote-transfer-disposal`). When the places don't fit the type, return 400 with a sentence for the traveller.
**Out:** `TransferResult`: `mode`, `from`, `to`, `hours`, `withReturn`, `childSeats`, `distanceKm`, `durationMin`, `waitingMin`, `freeCancelHours`, `options[]` (one per vehicle class: Transfer Rate id, class, name, models, image (first photo in the Vehicle's Images field in ClickUrTrip via ov_transfer_data `vehicles[].img`, else a neutral drawing), pax, bags, inclusions, **total price per car including the return trip and child seats**). Only vehicles that fit `pax` and the luggage.
**Routes:** `ov_transfer_routes` items also carry `mode` (and `hours` for hourly pages, e.g. `dubai-full-day-car-with-driver`).

### `ov_package_quote`
**In:** `packageId`, `date`, `rooms`, `adults`, `childrenWithBed`, `childrenNoBed`, `infants`.
**Out:** `PackageQuote` (`available`, `note`, `lines`, `total`, `wasTotal`).

### `ov_cart_price`
**In:** `items` (JSON text of `CartItem[]`), `coupon`.
**Out:** `CartPrice`: per item `price` or `error`, plus `needs` (`flight`, `pickup`, `dropoff`), `subtotal`, `discount`, `total`, `vat`, `couponApplied` / `couponError`. A bad coupon never fails the call.

## 5. Login, booking and payment (logged in)

### `ov_customer_login` ✅ built (test, 29 Nov)
**In:** `email`, `name`. **Out:** `{ userId, email, name, mobile, country, deleted, hasCustomer }`.
Steps: find or create the User by email → if the user has no Customer yet and is B2C (or has no type): B2C set-up as `new-b2c-google-user`, email verified, no registration email, **OV Customer** = yes, markup "B2C Default", default currency **AED** → `New-User-To-Customer-Create`, which bills non-INR customers from **Ola Voyage Tourism LLC SOC** (so the traveller's ledger sits under Ola Voyage) → record login time and mark OV Customer.
Note: Bubble fills User Type = B2C on every new account, so "User Type is empty" can't be used to spot new users (the same check in `vc_customer_login` never runs; fix it there before VizaCafe uses Bubble login).

### `ov_booking_create` (design agreed 29 Nov: reuse ClickUrTrip's online booking chain, no changes to shared workflows)
**In:** `user_id`, `email`, `items` (JSON, already priced by the site's server with the private key, never by the browser), `guest` (JSON), `coupon`, `source`, `attribution`.

ClickUrTrip's own B2C site books activities like this, and Ola Voyage reuses it as is:
1. **Query** (`query_details`): customer = the traveller's Customer (billing office Ola Voyage), service Activity, source Website/API, status *Awaiting Payment*, dates and pax, conversation (same fields as `vc_application_create`).
2. **Quotation** (`custom.quotation`, the cart): Query, Customer, **Office = Ola Voyage**, currency AED, ROE 1, guest name, contact no., pax counts.
3. Per cart item, schedule **`Auto-Quote-Activity`** (`cpSXo`) with Quote, Activity, Activity Rate (the chosen option's rate), Transfer Type (Ticket Only / Sharing / Private), Date, Total Pax, ROE 1, Pickup Area, Drop Area (activity's Area), Vehicle and Vehicle Count. It creates the **Add To Quote** line with ticket + transfer costs, slot, cancellation, inclusions.
4. Set the selling side so the books match what the traveller pays (website price incl. VAT): Add To Quote per-pax selling / markups, Quotation totals (`total_quote_number`, `office_cur_total_number`, quote total).
5. Return the booking (file no. = Query No).

**Confirmation after payment** (`ov_payment_verify`): run ClickUrTrip's **`Online-Booking-Confirm`** (`coaNc`, params Quotation + Payment_Id). It creates the Confirmed File (entry office = Quotation's Office, amounts from the Quotation), the gateway **Receipt** (`Online_Payment_Receipt`), and per Add To Quote **`Online-Activity-Confirm`** (Activity Booking, Individual Booking, Ticket, Service Booking, SIC/PVT transfer duty `select-SS-transfers`, Conf Individual Selling, **Invoice** under the file's office, Referral). Staff get the usual "New online booking" notification.

**Ola Voyage-only fixes, in Ola Voyage steps:** the shared receipt step records the money into the *first* ledger whose name contains "Nomod", whichever company it belongs to; Ola Voyage's step re-points that receipt (and its transaction) to **Ola Voyage's own Nomod ledger**, then adds the **Gateway Charge** row.

**Duplicate rule:** an Awaiting Payment booking with the same items for this email is returned with `existing: true`.
**Out:** `{ booking: Booking }`.

#### Built on test (29 Nov)
- `ov_booking_create` (cqNlm) **In:** `email`, `guest_name`, `mobile` (digits only), `country_code`, `start_date`, `end_date` (send as `YYYY-MM-DDT00:00:00+05:30`, ClickUrTrip stores midnight India time), `adults`, `children`, `infants`, `note`, `source`, `attribution`. **Out:** `{ quoteId, fileNo, queryId }`. Creates the Query (file no like `SQ-26114438`, per-service counter, source Web Site, Awaiting Payment, customer = the traveller's Customer) and the Quotation (Office = Ola Voyage Tourism LLC SOC, AED, ROE 1). The traveller must have signed in first (`ov_customer_login`) so their Customer exists.
- `ov_booking_add_item` (cqNls) **In:** `quote`, `activity`, `rate` (Activity Rate id = option id), `transfer_type` (display text: `Ticket Only` / `Sharing Transfer` / `Private Transfer`), `date`, `total_pax`, `transfer_rate`, `pickup_area`, `vehicle`, `vehicle_count`, `adult_sell`, `child_sell` (website price per person incl. transfer and VAT). **Out:** `{ lineId, sell, cost }`. Creates the Add To Quote line exactly like `Auto-Quote-Activity` (same cost formulas, slot, cancel-by date, inclusions/exclusions, areas, trip type RT, vehicle), but the selling side is the website price; markup = selling − cost. Adds it to the Quotation, refreshes Quotation totals (`total_quote_number`, `office_cur_total_number`, `total_markup_number`) and schedules ClickUrTrip's `Per-Pax-Breakup`.
- Tested: Burj Khalifa Non Prime, 2 adults, Bur Dubai: shared line sell 578 / cost 430; private 4-seater sell 608.50 / cost 460; Quotation total 1,186.50, markup 296.50.
- Receipt ledger: the existing "Nomod" ledger is Ola Voyage's, so `Online_Payment_Receipt` needs no change.

### `ov_payment_link_create`
**In:** `booking`, `email`, `success_url`, `failure_url`, `cancel_url`.
Reuses the app's **"Nomod Payment - Create Checkout"** API call (as `e_nomod_payment_create`), amount = booking total, `reference_id` = booking id. Returns the existing link if one is open; `{ paid: true }` if already paid.
**Out:** `{ url }`.

### `ov_payment_verify`
**In:** `booking`, `email` (empty when called by the webhook), `source` (`return` / `webhook`).
Asks Nomod for the checkout status. If paid (first time only): file paid, Query confirmed; Ola Voyage **invoice** to the traveller; **receipt** for the amount paid into the Nomod ledger; **Gateway Charge** row; staff task; items that need manual confirmation (packages, Rayna "on request") marked `on_request`. Safe to run twice.
**Out:** `{ paid, first, email, name, booking }`. The Worker sends the confirmation email when `first` is true.

### `ov_bookings_list` / `ov_booking_detail`
**In:** `email` (+ `booking`). **Out:** `{ bookings: Booking[] }` / `{ booking: Booking }`, with per-item status and voucher data (ref, pickup time and place, driver name/phone, vehicle) once assigned in ClickUrTrip.

### `ov_booking_cancel`
**In:** `booking`, `email`, `item?`. Unpaid → Cancelled. Paid → check each item's cancellation rule, create a refund request for staff, return `{ requested: true, message }`.

## 6. Calls from Bubble to the site

- **Cache purge** when a rate, activity or package changes: `POST https://olavoyage.ae/api/cache_purge` with `Authorization: Bearer <CACHE_PURGE_SECRET>`.
- **Nomod webhook** (set in Nomod's dashboard): `https://olavoyage.ae/api/nomod_webhook?key=<NOMOD_WEBHOOK_KEY>`. The Worker only reads the booking reference and calls `ov_payment_verify`.

### `ov_pickup_locations` ✅ built (test, 29 Nov)
**In:** nothing. **Out:** `{ locations: [{ id, name, type, areaId, areaName, lat, lng }] }`: every active, not-deleted ClickUrTrip **Location** (hotels, attractions, malls, airports…) that has an Area and a map pin (807 on test). Cached at the edge for a day, so it costs one Bubble call per day.

**How the site uses it (checkout pickup picker, `src/components/PickupPicker.tsx`):**
- For activities with a shared or private transfer, the guest must **pick** a place; free text isn't accepted.
- Our list first: type-ahead over ClickUrTrip's saved places, the chosen area's hotels first.
- "Not listed? Search Google Maps": `/api/place_search` + `/api/place_resolve` (logged-in only, key on the server). The pin is matched to an area by the 5 nearest saved places (none within 6 km = "couldn't match").
- If the place is in another area (e.g. Downtown hotel on a Deira price), the guest sees the price from that area and can **switch** (cart item area and price update) or pick a place in the original area. If that area has no pickup, they're sent back to the activity page.
- `booking_create` re-checks every pickup on the server (`checkPickups`) and refuses a mismatch.
- To send to Bubble when the booking is wired: `pickupId` → Add To Quote `Pickup Location`; Google place → `Pickup Address` (name + address, lat/lng).

**Setting needed:** `GOOGLE_MAPS_API_KEY` (Cloudflare → Variables and Secrets, type Secret). Google Cloud: enable **Places API (New)**, restrict the key to that API. Without it the Google button is hidden and only our list is used.

### Booking + payment flow ✅ built (test, 30 Nov) — live on the preview (`BUBBLE_LIVE` has `booking`)
1. `booking_create` (site) re-prices every activity line (`quoteWithBook`), checks pickups, then calls
   `ov_booking_create` → Query + Quotation (office Ola Voyage), and `ov_booking_add_item` per line with
   `adults/children/infants`, rate, transfer type (`Ticket Only` / `Sharing Transfer` / `Private Transfer`), transfer rate,
   vehicle + count, pickup area, **website price per person** (`adult_sell`, `child_sell`), `pickup_location`
   (ClickUrTrip Location id) and `pickup_note` (time, hotel/Google address, flight). The site stores its copy in D1 `ov_bookings`.
   Only activities for now; promo codes are refused for online payment until they are booked into the Quotation.
2. `payment_link_create` → `ov_payment_link_create` (cqNmv): Nomod Ola Voyage *Create Checkout* with reference = file no,
   amount = Quotation total. Only while the Quotation is *Awaiting Payment*. Out `{ url, id, status }`; the site keeps every checkout id.
3. `payment_verify` (return page) and `nomod_webhook` → `ov_payment_verify` (cqNmz): *Get Checkout status*; when status is
   `paid`, amount ≥ Quotation total, Quotation still *Awaiting Payment* and no Payment ID yet → schedules ClickUrTrip's
   **Online-Booking-Confirm** (confirmed file, receipt in the "Nomod" ledger, invoice, tickets, staff notification).
   Out `{ status, amount, reference, quoteStatus, total }`. A D1 lock makes sure the return page and webhook don't both confirm.
   The site then marks the booking paid and emails the guest.
4. Phone numbers go to Nomod as `+<digits>`; if Nomod rejects the number, the link is created without it.
- 30 Nov fix: `ov_booking_create` now also adds the Query to the Customer's **Queries** list (cqNnz) — ClickUrTrip's
  file_details page fills its "Query No" dropdown from that list, so without it the Confirmation tab stayed blank —
  and sets the Query source to **OlaVoyage.ae** (`olavoyage_ae`, cqNoA).
- 30 Nov: **VAT on invoices** — database trigger `ov invoice VAT - OlaVoyage.ae bookings` (cqNoB): when a Sales Invoice
  of an OlaVoyage.ae query has no Tax Method, it sets Ola Voyage's default Tax Method ("1. On Total Amount") and Tax Rate
  (VAT 5%), Basic Amount = total ÷ 1.05, Tax Amount = total − basic, Tax Included = no (same as the team's manual Ola Voyage
  invoices, e.g. TIV-58), and Selling CUR ROE = invoice total ÷ selling total (ClickUrTrip's step gave 0.5 on AED 2).
  Tested on SIV-292: basic 1.90 + VAT 0.10 = 2.00. Shared ClickUrTrip workflows unchanged.
- 30 Nov: `ov_booking_add_item` takes `start_time` (the guest's chosen time, sent as `YYYY-MM-DDTHH:MM:00+05:30` because
  ClickUrTrip shows times as India-time clock readings). cqNoE sets the line's Checkin/Start to it and Checkout/End to
  start + the activity's Duration; the Online confirm copies these into the service and individual bookings.
  Customer note is now "Booked on olavoyage.ae / Time: … / Pickup: … / Flight: …" (one per line).
- 30 Nov: **Selling Channels** replaces OV Online. New fields `Selling Channels` (list of Query_Source) on Activity and on
  Activity Rates. The website list (cqNlB), refresh-all (cqNks) and the rate trigger (cqNkt) now use
  "Selling Channels contains OlaVoyage.ae". New trigger cqNux: when an activity is newly ticked for OlaVoyage.ae its prices
  are refreshed at once. The 8 test activities were moved over. OV Online is no longer used (delete later, after OK).
  Rate-level Selling Channels: saved but not yet used by the site (planned rule: empty = follow activity; filled = must include OlaVoyage.ae).
- 30 Nov: forms wired (activity cqNyM/cqNyN, rate cqNyO–cqNyR; defaults OlaVoyage.ae + ClickUrTrip.com + Offline when empty).
  One-time fill `ov-fill-selling-channels` (cqNyh): rates with Show Online → 3 channels, others → Offline; activities with any
  Show Online rate → 3 channels, others → Offline; only fills empty ones. Ran on test 30 Nov; **run once on live after deploy**.

## Activity times (Dec 2026)
- New fields: Activity **SIC Pickup Times**, **SIC Return Times**; Activity Rates **SIC Pickup Times**, **SIC Return Times** (list of Slot).
  On the forms: activity form "Multidropdown SIC Pickup/Return Times" (cqOFf/cqOFh), rate form "Multidropdown Rate SIC Pickup/Return Times" (cqOFj/cqOFl), saved by cqNyM/cqNyN and cqNyO–cqNyR.
- Rule: a rate with no times uses the activity's times (the default). Shared transfer guests pick a pickup and a return time from these.
- Opening hours come from the activity's **Operations Details** (Time Start / Time End valid on the date).
  Private transfer pickup: from opening until 2 h before closing, every 30 min (08:00–18:00 when no hours); with an entry slot, at least 1 h before it.
  Ticket only, no slot: start = opening, end = closing. With a slot: start = slot, end = slot + Duration.
- `ov_activity_detail` (cqNlC) now returns `sicPickup`, `sicReturn`, `periods` (activity) and `sicPickup`, `sicReturn` (rate).
- `ov_booking_add_item` (cqNls) new params `end_time` (date) and `slot` (Slot display, e.g. "10:00"): cqOFd sets Check-out, cqOFe sets the line's Slot.
- `transfer_legs` (cqNyp SIC / cqNyq PVT): when 2 (one-way rate used both ways, attractions only), the transfer cost is added again.
- Tour Combos use **Tour** transfer rates (cqNlh searches the service type by the first word of the Tour Type).
  The site also works out a tour's "from" transfer price from the search when no transfer is linked to its rates, and ignores searched transfers when the activity has no Area.

## Chat assistant (Dec 2026)
- `POST /api/chat` `{ messages: [{role, content}], page }` → `{ reply }`. Code: `functions/_lib/chat.ts`, widget `src/components/ChatWidget.tsx`.
- OpenAI Chat Completions (default gpt-5.4-mini, reasoning off) with tools: list_destinations, search_activities, get_activity, quote_activity (same data as the pages, read through the Worker, never Bubble directly) and save_enquiry (D1 table `chat_enquiries` + email to bookings@olavoyage.ae).
- Brand rule: speaks only as Ola Voyage; any "ClickUrTrip" in data or replies is replaced. B2B/agents are helped and their details saved as kind "b2b".
- Secrets/vars in Cloudflare: `OPENAI_API_KEY` (required), optional `CHAT_MODEL` (any OpenAI chat model id), `CHAT_DAILY_LIMIT` (default 1500 messages/day), `CHAT_ENQUIRY_EMAIL`. Limit: 25 messages per visitor per 10 min.

## Transfer bookings (added 12 Dec 2026, Bubble test)

- **`ov_booking_create`** has a new optional input, **`service`** (Services option, sent by its name, e.g. `Transfer`). When it is empty it defaults to Activity, so activity bookings work as before. A booking with only transfers sends `Transfer`, which gives it a Transfer query number (TQ-…).
- **`ov_booking_add_transfer`** (cqOjg) adds one transfer line (Add To Quote) per leg.
  - **In:** `quote`, `transfer_rate`, `transfer_type` (`Private Transfer` / `Sharing Transfer`), `date` (pickup date and time, India clock), `pickup_area`, `drop_area`, `pickup_location`?, `vehicle`?, `vehicle_count`?, `adults`, `children`?, `infants`?, `sell` (what the guest pays for this leg), `unit_sell`? (private), `adult_sell`?/`child_sell`? (shared), `note`?.
  - **Cost** comes from the rate's Purchase prices: per car × cars for private, per adult/child for shared. **Selling** is the website price.
  - It also adds the line and the Transfer service to the quote, updates the quote totals and runs Per-Pax-Breakup.
  - Cancellation: **Refundable**, with "Cancel by date" 24 hours before pickup (matches the website).
  - **Out:** `{ lineId, cost, sell }`.
- **Return trips:** a return priced from one RT rate is one line. A return made of two one-way rates is two lines (the second is marked "Return leg").
- **After payment:** `Online-Booking-Confirm` has a new step, "Confirm website transfer lines". For each transfer line that has no activity, it runs ClickUrTrip's own **Confirm-Transfers-from-Quote**, which creates the Transfer Booking, Individual and Service Booking, the supplier purchase and the invoice.

## Holiday packages (added 12 Dec 2026, Bubble test)

Packages are **request to book**: the site shows the "from" price, the guest sends a request, staff confirm the price and send a Nomod payment link from ClickUrTrip.

- **`ov_package_data`** (new, POST, no params): every Tour Package with **Status = Published** and **OV Online = yes**.
  Returns `{packages:[{id, slug, title, cover, gallery[], cc, nights, days, minPax, baseAdults, from, cur, validFrom, validTill, tags[], cities[], itinerary[{day,title,text}], inc[], exc[], lines[{svc, opt, city, nights, hotel, stars, meal}]}]}`.
  Also returns `web:{itin, inc, exc, gallery[]}` from the builder's website section (used instead of the older fields when filled). Lines are found by searching Package Service Line by package, sorted by sort order.
  The site hides packages whose Rate Valid Till has passed. A package with no price it can work out shows "Price on request". Cached like the other data (purge with `cache_purge`).
- **`ov_booking_create`**: new optional param **`status`** (Query Status, display name such as `No Quote`; default stays Awaiting Payment).
  A package request sends `service: "Package"`, `status: "No Quote"`, so it gets a `PQ-` number and shows as a new package query to price.

- **`ov_package_rates`** (new, POST, param `pkg` = package id, text): the package's lines with everything needed to price them live: hotel, area, meal, room type, occupancy `[adults, extra beds, child with bed, child no bed, total]`, the room type's rates (`room, eb, cwb, cnb, from, till, tax, taxInc, tt, ttInc, minN, maxN, meal, on, del, cur, bo` blackouts), activity + option, transfer type and transfer rate, plus `markup:{hotel, transfer, activity}` from the markup record **"OlaVoyage.ae packages"**.
  The Worker (`functions/_lib/package-pricing.ts`) prices a guest's chosen date, rooms and add/remove choices from this. If any part has no usable rate, the quote is "on request" and the guest sends a request instead. Only published packages are visible to the API.

- **`ov_booking_set_package`** (new, POST, test 13 Dec): `quote` (Quotation), `package` (Tour Package, optional), `total`, `cost` (optional), `note`. Sets the Quotation's totals (`total_quote_number`, `office_cur_total_number`, markup = total − cost), Source Package, and adds the note (price breakdown, removed/added services). Out `{ total }`.
  **Pay online:** when every part of a package has a live rate, the guest can "Book and pay now". The site re-prices on the server, calls `ov_booking_create` (`service: "Package"`, Awaiting Payment → `PQ-` number), then `ov_booking_set_package`, then the usual Nomod link and `ov_payment_verify`. The package has no Add To Quote lines: after payment, staff book the hotels and services from the package (the site shows "being confirmed within 24 h"). A package must be booked on its own (not with other cart items).

- **Daily "from" price (test 13 Dec):** new Tour Package fields **OV From Price AED** (number) and **OV From Price Updated** (date); `ov_package_data` returns it as `web.ovFrom`. New endpoint **`ov_package_set_from`** (POST, `pkg` text id, `amount` number) saves it. The Worker's cron (`wrangler.toml` [triggers], 03:17 Dubai) works out each online package's cheapest price per person (2 adults, 1 room, next 8 weeks from 14 days out) and saves only changed prices, then refreshes the site cache. The site shows OV From Price AED, else Starting Rate, else "Price on request". Staff's Starting Rate is never changed.

What staff do: build the package in the package builder, set Status = Published, tick **OV Online**, fill Starting Rate, Rate Valid Till, cover image, itinerary and inclusions.
When a request arrives (email to bookings@olavoyage.ae plus the PQ query), price it, then send the guest the Nomod payment link.

## Google reviews (17 Dec)
- `/api/google_reviews` (Worker only, no Bubble): rating, review count and up to 5 latest reviews of the Ola Voyage Google Business Profile, from Google Places API (new), using the existing `GOOGLE_MAPS_API_KEY`. Cached 12 h (1 h when not found), so at most ~2 Google calls a day.
- The profile is found by name ("Ola Voyage Tourism Dubai", or Cloudflare variable `GOOGLE_PLACE_QUERY`); set variable `GOOGLE_PLACE_ID` to pin it exactly. Only a result whose name contains "Ola Voyage" is accepted.
- Shown as a footer badge and a "What our guests say" block on the home page, with a "Write a review" link. Hidden when Google has no profile/reviews. No review stars in structured data (Google ignores self-published business reviews).
- The Google Cloud key must have **Places API (New)** enabled (it already is for pickup hotel search).

## Guest reviews and trust cards (17 Dec)
- Table `reviews` in D1 (ADMIN_DB), created automatically. One review per booked item, only after the travel date, only by the guest who booked (checked against their bookings). New bookings now keep the product page (`url`) on each item; bookings made before 17 Dec have no page link, so they can't be reviewed online.
- Public `/api/reviews?kind=&url=` (rating, count, latest 30). Logged-in `/api/reviews_pending`, `/api/review_submit`.
- Shown on every activity page, package page and the transfers page (all transfer reviews together). Guests write them in My bookings → "Rate your trip"; after posting they're invited to also review on Google (offered to everyone, never only to happy guests).
- Admin → Reviews: hide/show and public reply.
- Trust cards (10+ years, direct with suppliers, own team, secure all-in prices, 24/7 help, real reviews) on home, activity, package and transfers pages: `src/components/Trust.tsx`.

## Reviews stored in ClickUrTrip (17 Dec)
- Website reviews are saved in ClickUrTrip's Review table (Source = olavoyage_ae, status "approved" at once).
- New Bubble workflows: `ov_review_create` (one review), `ov_reviews_list` (filter by product_id = page path, or "transfers", and status). Moderation reuses `vc_review_update` (status approved/hidden, reply).
- The site's D1 keeps only `reviewed_items` (which booked items were already reviewed) and `review_requests` (which bookings got the after-trip email).
- Daily cron (03:17 Dubai) emails "How was your trip?" once per booking, 1–3 days after the last trip date, to every guest.

## BnB partners (18 Dec)

Partners are ClickUrTrip customers (agents_data) with **BNB = yes**. Link = `olavoyage.ae/?p=<Referral Link>`, code = Referral Code, share = Referral discount sharing (0–1).

Rule per booked line: B2B price = cost × (1 + B2B markup: activities 0%, transfers 10%, packages 0%); pool = website price − B2B price; guest discount = pool × share; partner commission = the rest. Example: 127 / 100 → pool 27; share 20% → guest saves 5.40, partner earns 21.60. A typed code wins over the link (the link only fills the code box).

| Workflow | Params | Does |
|---|---|---|
| `ov_partner_lookup` | link / code / email | BNB partner `{partners:[{id,name,code,link,share,qr,email}]}` |
| `ov_partner_set_share` | partner, share (0–1) | saves the partner's pass-on share (partner area) |
| `ov_line_set_partner` | line, discount, commission | Add To Quote: Discount Total, RefCommission |
| `ov_booking_set_partner` | quote, partner, discount, commission, total | Quotation: Referrer, discount, total commission, total (Nomod charges this) |
| `ov_transfer_data` | — | rates now also return cost: `cu` unit, `ca` adult, `cc` child |

Site: cart preview (`cart_price`), booking (`live-booking.ts` → `applyPartner`), D1 `partner_sales`, partner area `/partner` (OTP login with the partner's ClickUrTrip email), Admin → Partners (owner marks earned sales paid out). Commission counts as earned once the booking is paid and its last date has passed.

### Referral commission fixes in ClickUrTrip (18 Dec, test)
- Online-Booking-Confirm step `cpeId` (add file to the Referrer's Referral Bookings): condition was inverted ("Referrer is empty"); now "Referrer is not empty".
- Cancel-Confirmed-File (`cogAE`) now reverses a file's **pending** referral commission: journals marked reversed (`cqOxi`), file Agent's Commission set to 0 (`cqOxk`), referral Transactions (Rewards/Bonus, voucher = file no.) set to status Reversed (`cqOxj`). Commission already paid out (status Completed) is left alone for accounts to handle.
