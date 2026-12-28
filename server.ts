import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { createSupabaseApiRouter } from './api/_lib/supabaseApi.js';
import { runLeadRoutingScheduler } from './api/_lib/leadsApi.js';
import { isLoyaltyModuleEnabled } from './api/_lib/loyaltyApi.js';
import { runJoshEventPlanner } from './api/_lib/joshPlanner.js';
import { ProductCopyError, generateProductCopy } from './api/_lib/productAiWriter.js';
import { guardEventPlannerRequest, guardProductCopyRequest } from './api/_lib/aiGuards.js';
import { buildDynamicSitemapXml } from './api/sitemap.js';
import { buildGoogleMerchantFeed } from './api/google-products.js';
import seoCrawlerHandler, { captureSeoRender } from './api/seo.js';
import cronPurgeLeadsHandler from './api/cron/purge-leads.js';
import cronLeadRoutingHandler from './api/cron/lead-routing.js';
import whatsappWebhookHandler from './api/whatsapp/webhook.js';
import whatsappFlowHandler from './api/whatsapp/flow.js';
import { resolveSeoDirectoryRoute } from './src/utils/seoDirectory.js';
import { getCanonicalLocationRedirectPath } from './src/utils/locationNormalization.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      const r = req as express.Request & { rawBody?: string; rawBodyBuffer?: Buffer };
      r.rawBody = buf.toString('utf8');
      r.rawBodyBuffer = Buffer.from(buf);
    },
  })
);
app.use('/api/db', createSupabaseApiRouter());
app.all('/api/cron/purge-leads', (req, res) => {
  void cronPurgeLeadsHandler(req, res);
});
app.all('/api/cron/lead-routing', (req, res) => {
  void cronLeadRoutingHandler(req, res);
});
app.all('/api/whatsapp/webhook', (req, res) => {
  void whatsappWebhookHandler(req, res);
});
app.all('/api/whatsapp/flow', (req, res) => {
  void whatsappFlowHandler(req, res);
});
app.all('/api/whatsapp/*', (_req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

const CRAWLER_UA_RE =
  /(googlebot|google-inspectiontool|google-site-verification|google-extended|adsbot-google|mediapartners-google|googleother|storebot-google|bingbot|bingpreview|bingwebmaster|adidxbot|msnbot|yandex|baiduspider|duckduckbot|duckassistbot|slurp|facebookexternalhit|facebot|meta-externalagent|meta-externalfetcher|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|applebot|embedly|quora|outbrain|rogerbot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|claude-user|anthropic-ai|perplexitybot|perplexity-user|amazonbot|bytespider|petalbot|mistralai-user|cohere-ai|youbot|ccbot|ahrefsbot|semrushbot|screaming frog|headlesschrome|chrome-lighthouse|lighthouse|muse|curl\/|wget\/)/i;

const CANONICAL_SITE_ORIGIN = 'https://www.findmybites.com';

function normalizeCanonicalSiteOrigin(rawOrigin: string): string {
  const cleaned = rawOrigin.replace(/\/+$/, '');
  try {
    const parsed = new URL(cleaned);
    const host = parsed.hostname.toLowerCase();
    if (host === 'findmybites.com' || host === 'www.findmybites.com') {
      return CANONICAL_SITE_ORIGIN;
    }
  } catch {
    // fall through
  }
  return cleaned;
}

function resolveBaseUrl(req: express.Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return normalizeCanonicalSiteOrigin(process.env.APP_URL);
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'www.findmybites.com')
    .split(',')[0]
    .trim();
  return normalizeCanonicalSiteOrigin(`${proto}://${host}`);
}

// Permanent HTTP 301 redirect from apex findmybites.com -> https://www.findmybites.com
// Ensures crawlers, Google Merchant Center, and users never see a mismatched non-www store URL.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostname = rawHost.split(':')[0];
  if (hostname === 'findmybites.com') {
    const target = `${CANONICAL_SITE_ORIGIN}${req.originalUrl || '/'}`;
    return res.redirect(301, target);
  }
  return next();
});

const DEFAULT_LLMS_TXT = `# FindMyBites

> FindMyBites (operating with PimpMyParty and BOX & BITE) is a Hyderabad-first local marketplace connecting customers with independent home bakers, custom cake artists, party caterers, balloon and theme decorators, and corporate gifting kitchens. Free storefront. No monthly fee. 0% commission on WhatsApp orders. A small commission applies only to orders paid through FindMyBites checkout.

## Core Pages

- [FindMyBites Homepage](https://www.findmybites.com/): Discover Hyderabad home bakers, custom cakes, Christmas boxes, party catering, and decor vendors.
- [Hyderabad Vendors Directory](https://www.findmybites.com/city/hyderabad): Browse active local bakers, caterers, and event vendors across Hyderabad and Secunderabad.
- [BOX & BITE Corporate Gifting](https://www.findmybites.com/box-and-bite): Artisanal corporate hampers, meeting snack boxes, and custom-branded team gifting boxes.
- [For Bakers & Vendors](https://www.findmybites.com/for-bakers): Free one-page online storefront, QR menu poster, and WhatsApp ordering for home bakers, caterers, and party decorators.

## Company, Contact & Legal

- [About FindMyBites](https://www.findmybites.com/about): Platform overview and Hyderabad coverage.
- [Contact Us](https://www.findmybites.com/contact): Reach FindMyBites Hyderabad via hello@findmybites.com or +91 77998 74374.
- [Terms & Conditions](https://www.findmybites.com/terms): Platform and independent vendor terms.
- [Privacy Policy](https://www.findmybites.com/privacy): Customer and vendor data privacy policy.
- [Refund & Cancellation Policy](https://www.findmybites.com/refund-policy): Order cancellation and refund terms.
- [Shipping & Delivery Policy](https://www.findmybites.com/shipping-policy): Delivery slots and kitchen pickup policy.
`;

function loadLlmsMarkdown(): string {
  for (const candidate of [
    path.resolve(__dirname, 'public', 'llms.txt'),
    path.resolve(__dirname, 'dist', 'llms.txt'),
  ]) {
    if (fs.existsSync(candidate)) {
      try {
        return fs.readFileSync(candidate, 'utf8');
      } catch {
        // fall through to default
      }
    }
  }
  return DEFAULT_LLMS_TXT;
}

const KNOWN_SINGLE_SEGMENT_ROUTES = new Set([
  'about',
  'about-us',
  'contact',
  'contact-us',
  'terms',
  'terms-and-conditions',
  'privacy',
  'privacy-policy',
  'refund',
  'refund-policy',
  'cancellation-policy',
  'shipping',
  'shipping-policy',
  'delivery-policy',
  'box-and-bite',
  'for-bakers',
  'claim',
  'admin',
  'pricing',
  'explore',
  'christmas',
  'shop',
  'discover',
  'how-it-works',
  'wallet',
]);

function isKnownSpaRoute(pathname: string): boolean {
  const clean = (pathname || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return true;
  const segments = clean.split('/').filter(Boolean).map((s) => s.toLowerCase());
  if (segments.length === 0) return true;
  if (segments.length === 1) {
    return KNOWN_SINGLE_SEGMENT_ROUTES.has(segments[0]) || segments[0].startsWith('@');
  }
  if (segments.length === 2) {
    if (
      segments[0] === 'v' ||
      segments[0] === 'b' ||
      segments[0] === 's' ||
      segments[0] === 'c' ||
      segments[0] === 'fmb' ||
      segments[0] === 'city' ||
      segments[0] === 'category' ||
      segments[0] === 'box-and-bite' ||
      segments[0] === 'lead-respond'
    ) {
      return true;
    }
  }
  if (segments.length === 3 && segments[0] === 'shop' && segments[1] === 'category') {
    return true;
  }
  if (segments.length === 4 && segments[0] === 'shop' && segments[1] === 'p') {
    return true;
  }
  try {
    return Boolean(resolveSeoDirectoryRoute(clean));
  } catch {
    return false;
  }
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolveBaseUrl(req);
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Content-Signal: search=yes, ai-input=yes, ai-train=yes',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /claim',
      'Disallow: /lead-respond/',
      '',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      '',
      'User-agent: GPTBot',
      'Allow: /',
      '',
      'User-agent: ClaudeBot',
      'Allow: /',
      '',
      'User-agent: PerplexityBot',
      'Allow: /',
      '',
      'User-agent: Google-Extended',
      'Allow: /',
      '',
      `Sitemap: ${baseUrl}/sitemap.xml`,
    ].join('\n')
  );
});

app.get('/llms.txt', async (_req, res) => {
  try {
    await seoCrawlerHandler({ query: { path: '/llms.txt' } }, res);
  } catch {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/markdown; charset=utf-8').send(loadLlmsMarkdown());
  }
});

app.get(['/BingSiteAuth.xml', '/bingsiteauth.xml'], async (_req, res) => {
  try {
    await seoCrawlerHandler({ query: { path: '/BingSiteAuth.xml' } }, res);
  } catch {
    res.setHeader('Cache-Control', 'public, max-age=60');
    res
      .type('application/xml; charset=utf-8')
      .send('<?xml version="1.0"?>\n<users>\n\t<user>734C7DC88DCCD9D5ED2E45C791F2F85E</user>\n</users>\n');
  }
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    const baseUrl = resolveBaseUrl(req);
    const xml = await buildDynamicSitemapXml(baseUrl);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.type('application/xml; charset=utf-8').send(xml);
  } catch (err) {
    console.error('Dynamic sitemap error:', err);
    res.status(500).type('text/plain').send('Failed to generate sitemap');
  }
});

app.get('/google-products.xml', async (_req, res) => {
  try {
    const result = await buildGoogleMerchantFeed(CANONICAL_SITE_ORIGIN);
    res.setHeader('Cache-Control', 'public, max-age=900');
    res.setHeader('X-Feed-Item-Count', String(result.itemCount));
    res.setHeader('X-Feed-Vendor-Count', String(result.vendorCount));
    res.type('application/xml; charset=utf-8').send(result.xml);
  } catch (err) {
    console.error('Google Merchant product feed error:', err);
    res.status(500).type('text/plain').send('Failed to generate Google product feed');
  }
});

// Send X-Robots-Tag: noindex, nofollow on Stamp Cards routes (/s/*, /c/*) and disabled loyalty pages
app.use((req, res, next) => {
  if (req.method === 'GET') {
    const clean = (req.path || '/').replace(/\/+$/, '').toLowerCase();
    if (
      clean === '/s' ||
      clean.startsWith('/s/') ||
      clean === '/c' ||
      clean.startsWith('/c/') ||
      clean === '/lead-respond' ||
      clean.startsWith('/lead-respond/')
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store');
    } else if (
      !isLoyaltyModuleEnabled() &&
      (clean === '/discover' ||
        clean === '/wallet' ||
        clean === '/how-it-works' ||
        clean === '/b' ||
        clean.startsWith('/b/'))
    ) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
  }
  return next();
});

// Advertise AI/agent resources via RFC 8288 Link headers and serve Markdown on Accept: text/markdown
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const p = req.path || '/';
  if (p === '/' || p === '') {
    res.setHeader(
      'Link',
      '</llms.txt>; rel="describedby"; type="text/markdown", </sitemap.xml>; rel="sitemap"; type="application/xml"'
    );
  }
  const accept = String(req.headers.accept || '').toLowerCase();
  const wantsMarkdown =
    accept.includes('text/markdown') &&
    (!accept.includes('text/html') ||
      accept.indexOf('text/markdown') < accept.indexOf('text/html'));
  if (
    wantsMarkdown &&
    !p.startsWith('/api/') &&
    !p.startsWith('/assets/') &&
    !p.startsWith('/icons/') &&
    !p.startsWith('/src/')
  ) {
    res.setHeader('Vary', 'Accept');
    if (!isKnownSpaRoute(p)) {
      return res
        .status(404)
        .type('text/markdown; charset=utf-8')
        .send(`# 404 Not Found\n\nThe requested path \`${p}\` does not exist on FindMyBites.\n`);
    }
    return res.type('text/markdown; charset=utf-8').send(loadLlmsMarkdown());
  }
  return next();
});

// Permanent HTTP 301 redirects for legacy/typo location URLs (e.g. /hyderabad/sesunderabad/... -> /hyderabad/secunderabad/...)
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const p = req.path || '/';
  if (
    p.startsWith('/api/') ||
    p.startsWith('/assets/') ||
    p.startsWith('/icons/') ||
    p.startsWith('/src/')
  ) {
    return next();
  }
  const canonicalTarget = getCanonicalLocationRedirectPath(req.originalUrl || p);
  if (canonicalTarget) {
    return res.redirect(301, canonicalTarget);
  }

  // Short campaign redirects (HTTP 302) for social bio, Facebook groups & print links
  const lowerPath = p.replace(/\/+$/, '').toLowerCase();
  if (lowerPath === '/join' || lowerPath === '/bio' || lowerPath === '/fb') {
    const incomingParams = new URLSearchParams(
      (req.originalUrl || '').includes('?') ? (req.originalUrl || '').split('?').slice(1).join('?') : ''
    );
    const outParams = new URLSearchParams();
    if (lowerPath === '/bio') {
      outParams.set('utm_source', 'instagram');
      outParams.set('utm_medium', 'bio');
      outParams.set('utm_campaign', 'vendor_recruitment');
    } else if (lowerPath === '/fb') {
      outParams.set('utm_source', 'facebook');
      outParams.set('utm_medium', 'group');
      outParams.set('utm_campaign', 'vendor_recruitment');
    }
    incomingParams.forEach((val, key) => {
      if (!outParams.has(key)) {
        outParams.set(key, val);
      }
    });
    const qs = outParams.toString();
    return res.redirect(302, qs ? `/for-bakers?${qs}` : '/for-bakers');
  }

  return next();
});

// Server-side SEO pre-rendering for Search Engine & Social Media Crawlers
app.use(async (req, res, next) => {
  if (req.method !== 'GET') return next();
  const ua = String(req.headers['user-agent'] || '');
  if (!CRAWLER_UA_RE.test(ua)) return next();

  const p = req.path || '/';
  if (
    p.startsWith('/api/') ||
    p.startsWith('/assets/') ||
    p.startsWith('/icons/') ||
    p.startsWith('/src/') ||
    p.startsWith('/@vite') ||
    p.startsWith('/node_modules') ||
    /\.(js|css|png|jpg|jpeg|webp|avif|svg|ico|json|webmanifest|xml|txt|map|woff2?)$/i.test(p)
  ) {
    return next();
  }

  try {
    await seoCrawlerHandler(
      {
        query: {
          path: p,
          item: typeof req.query.item === 'string' ? req.query.item : undefined,
        },
      },
      {
        status: (code: number) => {
          res.status(code);
          return {
            status: () => res as unknown as never,
            setHeader: (k: string, v: string) => res.setHeader(k, v),
            send: (body: string) => res.send(body),
          };
        },
        setHeader: (k: string, v: string) => res.setHeader(k, v),
        send: (body: string) => res.send(body),
      }
    );
  } catch (err) {
    console.error('Crawler SSR render error:', err);
    next();
  }
});

// =========================================================================
// Josh AI Event Planner powered by Google Gemini (Shared Engine)
// =========================================================================
app.post('/api/ai/event-planner', async (req, res) => {
  try {
    const guarded = await guardEventPlannerRequest(req.headers, req.body, req.ip);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds) {
        res.setHeader('Retry-After', String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }
    const result = await runJoshEventPlanner(guarded.data);
    return res.json(result);
  } catch (err: unknown) {
    console.error('AI event planner error:', err instanceof Error ? err.message : err);
    const plannerErr = err as { httpStatus?: number; userMessage?: string };
    const status =
      typeof plannerErr?.httpStatus === 'number' &&
      plannerErr.httpStatus >= 400 &&
      plannerErr.httpStatus < 600
        ? plannerErr.httpStatus
        : 503;
    const message =
      typeof plannerErr?.userMessage === 'string' && plannerErr.userMessage.trim()
        ? plannerErr.userMessage
        : 'Event Planner could not generate a plan right now. Please try again.';
    return res.status(status).json({ error: message });
  }
});

// =========================================================================
// Business Plan AI Writer: Product Description & Instagram Caption (Gemini)
// =========================================================================
app.post('/api/ai/product-copy', async (req, res) => {
  try {
    const guarded = await guardProductCopyRequest(req.headers, req.body);
    if (!guarded.ok) {
      if (guarded.retryAfterSeconds) {
        res.setHeader('Retry-After', String(guarded.retryAfterSeconds));
      }
      return res.status(guarded.status).json({ error: guarded.error });
    }
    const result = await generateProductCopy(guarded.data);
    return res.json(result);
  } catch (err: unknown) {
    console.error('AI product copy error:', err);
    const httpStatus =
      err instanceof ProductCopyError && err.httpStatus >= 400 ? err.httpStatus : 503;
    const message =
      err instanceof ProductCopyError
        ? err.message
        : 'AI Writer could not generate copy right now. Please try again.';
    return res.status(httpStatus).json({ error: message });
  }
});

function resolveServerBind(): { port: number; host: string; isProd: boolean } {
  const args = process.argv.slice(2);
  let cliPort: number | undefined;
  let cliHost: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' || arg === '-p') {
      const next = Number(args[i + 1]);
      if (Number.isInteger(next) && next > 0 && next <= 65535) {
        cliPort = next;
      }
      i += 1;
    } else if (arg.startsWith('--port=')) {
      const next = Number(arg.slice('--port='.length));
      if (Number.isInteger(next) && next > 0 && next <= 65535) {
        cliPort = next;
      }
    } else if (arg === '--host') {
      if (args[i + 1] && !args[i + 1].startsWith('-')) {
        cliHost = args[i + 1];
        i += 1;
      }
    } else if (arg.startsWith('--host=')) {
      cliHost = arg.slice('--host='.length) || undefined;
    }
  }

  const distDir = path.resolve(__dirname, 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (path.extname(__filename) === '.js' && fs.existsSync(distDir));
  const envPort = Number(process.env.PORT);
  const port =
    cliPort ??
    (isProd && Number.isInteger(envPort) && envPort > 0 && envPort <= 65535 ? envPort : 3000);
  const host = cliHost || '0.0.0.0';
  return { port, host, isProd };
}

async function startServer() {
  const { port, host, isProd } = resolveServerBind();
  const distDir = path.resolve(__dirname, 'dist');
  const httpServer = http.createServer(app);

  const srcImagesDir = path.resolve(__dirname, 'src/assets/images');
  if (fs.existsSync(srcImagesDir)) {
    app.use('/src/assets/images', (req, _res, next) => {
      if (/\.jpe?g$/i.test(req.path)) {
        const requestedFile = path.basename(req.path);
        const webpFile = requestedFile.replace(/\.jpe?g$/i, '.webp');
        if (
          !fs.existsSync(path.join(srcImagesDir, requestedFile)) &&
          fs.existsSync(path.join(srcImagesDir, webpFile))
        ) {
          req.url = req.url.replace(/\.jpe?g(\?|$)/i, '.webp$1');
        }
      }
      next();
    });
  }

  // Helper: inject the exact server-rendered metadata and semantic <main> HTML into the SPA index.html
  // so human browsers (even with JS disabled) and crawlers receive substantively identical initial HTML.
  const injectSeoIntoSpaShell = async (
    req: express.Request,
    res: express.Response,
    rawTemplate: string
  ): Promise<{ status: number; html: string; redirectTo?: string }> => {
    const p = req.path || '/';
    const item = typeof req.query.item === 'string' ? req.query.item : undefined;
    try {
      const captured = await captureSeoRender(p, item);
      if (captured.headers['x-robots-tag']) {
        res.setHeader('X-Robots-Tag', captured.headers['x-robots-tag']);
      }
      if (
        (captured.status === 301 || captured.status === 302) &&
        captured.headers['location']
      ) {
        return {
          status: captured.status,
          html: '',
          redirectTo: captured.headers['location'],
        };
      }
      let out = rawTemplate;
      if (captured.headMetaHtml) {
        out = out
          .replace(/<title>[\s\S]*?<\/title>/i, '')
          .replace(/<meta\s+name="(?:description|keywords|robots)"[^>]*>/gi, '')
          .replace(/<link\s+rel="canonical"[^>]*>/gi, '')
          .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, '')
          .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, '');
        out = out.replace('</head>', `  ${captured.headMetaHtml}\n  </head>`);
      }
      if (captured.bodyInnerHtml) {
        out = out.replace(
          /<div\s+id="root"\s*><\/div>/i,
          `<div id="root"><div id="ssr-initial-content" style="max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,-apple-system,sans-serif;line-height:1.6;">${captured.bodyInnerHtml}</div></div>`
        );
      }
      const status = isKnownSpaRoute(p) ? (captured.status === 404 ? 404 : 200) : 404;
      return { status, html: out };
    } catch (err) {
      console.error('Universal SSR shell injection fallback:', err);
      return { status: isKnownSpaRoute(p) ? 200 : 404, html: rawTemplate };
    }
  };

  const isHtmlDocumentRequest = (req: express.Request): boolean => {
    if (req.method !== 'GET') return false;
    const p = req.path || '/';
    if (
      p.startsWith('/api/') ||
      p.startsWith('/assets/') ||
      p.startsWith('/icons/') ||
      p.startsWith('/src/') ||
      p.startsWith('/@') ||
      p.startsWith('/node_modules') ||
      /\.(js|mjs|cjs|ts|tsx|css|png|jpg|jpeg|webp|avif|svg|ico|json|webmanifest|xml|txt|map|woff2?)$/i.test(
        p
      )
    ) {
      return false;
    }
    return true;
  };

  if (isProd && fs.existsSync(distDir)) {
    if (fs.existsSync(srcImagesDir)) {
      app.use('/src/assets/images', express.static(srcImagesDir, { maxAge: '7d' }));
    }
    const distIndexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('/sw.js') || filePath.endsWith('/registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('/manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      })
    );
    app.get('*', async (req, res) => {
      if (!isHtmlDocumentRequest(req)) {
        return res.status(404).end();
      }
      const { status, html, redirectTo } = await injectSeoIntoSpaShell(req, res, distIndexHtml);
      if (redirectTo) {
        return res.redirect(status, redirectTo);
      }
      res.status(status).type('text/html; charset=utf-8').send(html);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const wsConfig = hmrDisabled ? (false as const) : { server: httpServer };
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : true,
        ws: wsConfig,
      },
      plugins: [
        {
          name: 'attach-express-ws-server',
          config() {
            return {
              server: {
                allowedHosts: true,
                hmr: hmrDisabled ? false : true,
                ws: wsConfig,
              },
            };
          },
          // Guard Vite 8 @vite/client against WebSocket errors when DISABLE_HMR=true or socket isn't open
          transform(code, id) {
            if (!id.includes('vite/dist/client/client.mjs')) return null;
            let nextCode = code;
            if (nextCode.includes('ws.send(JSON.stringify(data))')) {
              nextCode = nextCode.replace(
                'ws.send(JSON.stringify(data))',
                'if (ws && ws.readyState === 1) ws.send(JSON.stringify(data))'
              );
            }
            if (hmrDisabled) {
              nextCode = nextCode
                .replace('async connect(handlers) {', 'async connect(handlers) { return;')
                .replace('await wsTransport.disconnect();', 'return;')
                .replace('wsTransport.send(data);', 'return;');
            }
            return nextCode !== code ? { code: nextCode, map: null } : null;
          },
        },
      ],
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get('*', async (req, res, next) => {
      if (!isHtmlDocumentRequest(req)) return next();
      try {
        const rawIndex = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawIndex);
        const { status, html, redirectTo } = await injectSeoIntoSpaShell(req, res, transformed);
        if (redirectTo) {
          return res.redirect(status, redirectTo);
        }
        res.status(status).type('text/html; charset=utf-8').send(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  httpServer.listen(port, host, () => {
    console.log(`FindMyBites × PimpMyParty server listening on http://${host}:${port}`);
    startLeadRoutingBackgroundScheduler();
  });
}

function startLeadRoutingBackgroundScheduler(): void {
  if (process.env.DISABLE_LEAD_SCHEDULER === 'true') return;
  const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
  const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supabaseUrl || !supabaseKey) return;

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let running = false;
  const runTick = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await runLeadRoutingScheduler(supabase);
      const totalActions =
        summary.releasedQueuedCount +
        summary.reminded30mCount +
        summary.reassigned2hCount +
        summary.reviewInvitesSentCount;
      if (totalActions > 0) {
        console.log('[LeadRoutingScheduler] Completed tick:', summary);
      }
    } catch (err) {
      console.error(
        '[LeadRoutingScheduler] Tick failed:',
        err instanceof Error ? err.message : err
      );
    } finally {
      running = false;
    }
  };

  // Run once shortly after boot (for overnight queued alerts) and every 5 minutes thereafter.
  const initialTimer = setTimeout(() => {
    void runTick();
  }, 20_000);
  if (typeof initialTimer.unref === 'function') initialTimer.unref();

  const interval = setInterval(() => {
    void runTick();
  }, 5 * 60 * 1000);
  if (typeof interval.unref === 'function') interval.unref();
}

startServer();
