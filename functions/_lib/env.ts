// Settings the server layer reads. Locally they come from `.dev.vars`;
// on Cloudflare: wrangler.toml [vars], or Worker > Settings > Variables and Secrets.
export interface Env {
  /** Base URL of the Bubble backend workflow API, e.g. https://clickurtrip.com/version-test/api/1.1/wf */
  BUBBLE_API_BASE?: string;
  /** Private bearer token for the Bubble API. Secret: never sent to the browser. */
  BUBBLE_API_TOKEN?: string;
  /** Signs the login session cookie. Secret. */
  SESSION_SECRET?: string;
  /** Shared secret Bubble sends when it calls /api/cache_purge. Secret. */
  CACHE_PURGE_SECRET?: string;
  /** ZeptoMail "Send Mail" token of the Ola Voyage mail agent. Secret. Without it, email login runs in sample mode (code 123456). */
  ZEPTOMAIL_TOKEN?: string;
  /** ZeptoMail API address. */
  ZEPTOMAIL_API_URL?: string;
  /** Sender shown to customers, e.g. noreply@olavoyage.ae and "Ola Voyage". */
  MAIL_FROM?: string;
  MAIL_FROM_NAME?: string;
  /** Random text added to the Nomod webhook address (?key=…), so only Nomod's calls are accepted. Secret. */
  NOMOD_WEBHOOK_KEY?: string;
  /** Google Maps Places API key (pickup hotel search when a hotel isn't in ClickUrTrip's list). Secret. */
  GOOGLE_MAPS_API_KEY?: string;
  /** Optional: Google Place ID of the Ola Voyage Business Profile (reviews). Without it the profile is found by name. Variable. */
  GOOGLE_PLACE_ID?: string;
  /** Optional: name Google searches for when GOOGLE_PLACE_ID is not set (default "Ola Voyage Tourism Dubai"). Variable. */
  GOOGLE_PLACE_QUERY?: string;
  /** OpenAI API key for the chat assistant (/api/chat). Secret. Without it the chat points guests to the contact page. */
  OPENAI_API_KEY?: string;
  /** Optional: OpenAI model for the chat assistant (default gpt-5.4-mini). */
  CHAT_MODEL?: string;
  /** Optional: most chat messages per day for the whole site (default 1500). */
  CHAT_DAILY_LIMIT?: string;
  /** Optional: where chat enquiries are emailed (default bookings@olavoyage.ae). */
  CHAT_ENQUIRY_EMAIL?: string;
  /** WhatsApp login: Ola Voyage's WhatsApp Business number guests send their code to (digits, e.g. 9714xxxxxxx). Variable. */
  OLA_WA_NUMBER?: string;
  /** "1" while testing (e.g. Meta's test number): the WhatsApp button only shows after visiting any page with ?wa_test=1. */
  WA_LOGIN_TESTERS?: string;
  /** WhatsApp login, own number: Meta app secret, checks webhook calls really come from Meta. Secret. */
  WA_APP_SECRET?: string;
  /** WhatsApp login, own number: any random text, typed again in Meta when saving the webhook. Secret. */
  WA_VERIFY_TOKEN?: string;
  /** WhatsApp login, shared ClickUrTrip number: secret ClickUrTrip sends when it forwards OLA- codes to /api/wa/forward. Secret. */
  WA_FORWARD_SECRET?: string;
  /** Cloudflare D1 database for the admin panel (SEO, tracking, redirects). */
  ADMIN_DB?: D1Like;
  /** "1" forces the mock API even when Bubble settings exist. */
  USE_MOCK?: string;
}

export const useMock = (env: Env) =>
  env.USE_MOCK === '1' || !env.BUBBLE_API_BASE || !env.BUBBLE_API_TOKEN;

/** The parts of Cloudflare's D1 database the Worker uses (kept local so the site build needs no extra types). */
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): D1Statement;
  } & D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
  exec(sql: string): Promise<unknown>;
}
export interface D1Statement {
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
