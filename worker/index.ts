// Cloudflare Worker entry: /api/* goes to the server layer; everything else is
// the website from dist/ (unknown paths fall back to index.html for the app).
// Page HTML gets its SEO details (title, description, preview, structured data) written in per page,
// using the admin panel's settings (olavoyage.ae/admin, stored in D1).
import type { Env } from '../functions/_lib/env';
import { handleAdmin, serveMedia } from '../functions/_lib/admin/api';
import { handle } from '../functions/_lib/router';
import { purgeAll } from '../functions/_lib/cache';
import { refreshPackageFromPrices } from '../functions/_lib/live-packages';
import { sendReviewRequests } from '../functions/_lib/review-requests';
import { useMock } from '../functions/_lib/env';
import { cleanSlug } from '../functions/_lib/live-activities';
import { catalogPages, llmsTxt, redirectFor, robotsTxt, sitemapImagesXml, sitemapPagesXml, sitemapXml, withSeo } from '../functions/_lib/seo';

type WorkerEnv = Env & { ASSETS: Fetcher };

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    // One address for search engines: www.olavoyage.ae → olavoyage.ae.
    if (url.hostname === 'www.olavoyage.ae') return Response.redirect(`https://olavoyage.ae${pathname}${url.search}`, 301);
    if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, () => catalogPages(env));
    if (pathname.startsWith('/api/')) return handle(request, env);
    if (pathname.startsWith('/media/')) return serveMedia(env, pathname.slice(7));
    if (pathname === '/robots.txt') return robotsTxt(env);
    if (pathname === '/sitemap.xml') return sitemapXml(request, env);
    if (pathname === '/sitemap-pages.xml') return sitemapPagesXml(request, env);
    if (pathname === '/sitemap-images.xml') return sitemapImagesXml(request, env);
    if (pathname === '/llms.txt') return llmsTxt(request, env);
    // Old tour addresses with "+", double or trailing dashes → the clean address, permanently.
    const tour = /^\/things-to-do\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
    if (tour && request.method === 'GET') {
      const raw = decodeURIComponent(tour[2]);
      const clean = cleanSlug(raw);
      if (clean && clean !== raw) return Response.redirect(`${url.origin}/things-to-do/${tour[1]}/${clean}${url.search}`, 301);
    }
    if (request.method === 'GET' && !pathname.startsWith('/admin')) {
      const redirect = await redirectFor(env, request);
      if (redirect) return redirect;
    }
    const res = await env.ASSETS.fetch(request);
    const isPage = request.method === 'GET' && !/\.[a-z0-9]{2,5}$/i.test(pathname) && (res.headers.get('content-type') ?? '').includes('text/html');
    return isPage ? withSeo(request, env, res) : res;
  },

  /** Daily (wrangler.toml [triggers]): save each package's "from" price in ClickUrTrip, then refresh the site's copy. */
  async scheduled(_event: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    if (useMock(env)) return;
    ctx.waitUntil(
      refreshPackageFromPrices(env)
        .then(async (r) => {
          console.log('package from prices', r);
          if (r.updated) await purgeAll();
        })
        .catch((e) => console.error('package from prices failed', e)),
    );
    ctx.waitUntil(
      sendReviewRequests(env)
        .then((r) => console.log('review requests', r))
        .catch((e) => console.error('review requests failed', e)),
    );
  },
} satisfies ExportedHandler<WorkerEnv>;
