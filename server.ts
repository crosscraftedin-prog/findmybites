import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createSupabaseApiRouter } from './api/_lib/supabaseApi.js';
import { runJoshEventPlanner } from './api/_lib/joshPlanner.js';
import { generateProductCopy } from './api/_lib/productAiWriter.js';
import { guardEventPlannerRequest, guardProductCopyRequest } from './api/_lib/aiGuards.js';
import { buildDynamicSitemapXml } from './api/sitemap.js';
import seoCrawlerHandler from './api/seo.js';
import cronPurgeLeadsHandler from './api/cron/purge-leads.js';
import whatsappWebhookHandler from './api/whatsapp/webhook.js';
import { resolveSeoDirectoryRoute } from './src/utils/seoDirectory.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(
  express.json({
    limit: '12mb',
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  })
);
app.use('/api/db', createSupabaseApiRouter());
app.all('/api/cron/purge-leads', (req, res) => {
  void cronPurgeLeadsHandler(req, res);
});
app.all('/api/whatsapp/webhook', (req, res) => {
  void whatsappWebhookHandler(req, res);
});

const CRAWLER_UA_RE =
  /(googlebot|google-inspectiontool|google-site-verification|bingbot|bingpreview|bingwebmaster|adidxbot|msnbot|yandex|baiduspider|duckduckbot|slurp|facebookexternalhit|facebot|meta-externalagent|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|applebot|embedly|quora|outbrain|rogerbot|gptbot|oai-searchbot|chatgpt-user|claudebot|perplexitybot)/i;

function resolveBaseUrl(req: express.Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.findmybites.com';
  return `${proto}://${host}`;
}

const DEFAULT_LLMS_TXT = `# FindMyBites

> FindMyBites (operating with PimpMyParty and BOX & BITE) is a Hyderabad-first local marketplace connecting customers with independent home bakers, custom cake artists, party caterers, balloon and theme decorators, and corporate gifting kitchens. Bakers and vendors get free storefronts and free QR posters — no monthly fee on the Free plan. A small commission applies only to orders paid through FindMyBites checkout.

## Core Pages

- [FindMyBites Homepage](https://www.findmybites.com/): Discover Hyderabad home bakers, custom cakes, Christmas boxes, party catering, and decor vendors.
- [Hyderabad Vendors Directory](https://www.findmybites.com/city/hyderabad): Browse active local bakers, caterers, and event vendors across Hyderabad and Secunderabad.
- [Discover Food & Loyalty Rewards](https://www.findmybites.com/discover): Browse real cafes, bakeries, restaurants, flash deals, and digital loyalty rewards.
- [BOX & BITE Corporate Gifting](https://www.findmybites.com/box-and-bite): Artisanal corporate hampers, meeting snack boxes, and custom-branded team gifting boxes.
- [For Bakers & Vendors](https://www.findmybites.com/for-bakers): Free one-page online storefront, QR menu poster, and WhatsApp ordering for home bakers, caterers, and party decorators.

## Company, Contact & Legal

- [About FindMyBites](https://www.findmybites.com/about): Platform overview and Hyderabad coverage.
- [Contact Us](https://www.findmybites.com/contact): Reach FindMyBites Hyderabad via hello@findmybites.com or +91 90526 81374.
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
      segments[0] === 'fmb' ||
      segments[0] === 'city' ||
      segments[0] === 'category' ||
      segments[0] === 'box-and-bite'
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
      '',
      'User-agent: OAI-SearchBot',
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
    console.error('AI event planner error:', err);
    return res.status(503).json({
      error: 'Event Planner could not generate a plan right now. Please try again.',
    });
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
    return res.status(503).json({
      error: 'AI Writer could not generate copy right now. Please try again.',
    });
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

  if (isProd && fs.existsSync(distDir)) {
    if (fs.existsSync(srcImagesDir)) {
      app.use('/src/assets/images', express.static(srcImagesDir, { maxAge: '7d' }));
    }
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      const status = isKnownSpaRoute(req.path) ? 200 : 404;
      res.status(status).sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const wsConfig = { server: httpServer };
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
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(port, host, () => {
    console.log(`FindMyBites × PimpMyParty server listening on http://${host}:${port}`);
  });
}

startServer();
