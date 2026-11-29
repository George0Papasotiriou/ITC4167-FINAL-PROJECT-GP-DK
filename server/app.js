import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sessionMiddleware } from './auth.js';
import authRoutes from './routes/auth.js';
import citizenRoutes from './routes/citizen.js';
import marketRoutes from './routes/market.js';
import partnerRoutes from './routes/partner.js';
import adminRoutes from './routes/admin.js';
import openRoutes from './routes/open.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(db, { serveClient = true } = {}) {
  const app = express();
  app.set('trust proxy', 1); // Railway terminates TLS at its edge proxy
  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'img-src': ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
        'connect-src': ["'self'", 'https://storage.googleapis.com', 'https://tfhub.dev', 'https://www.kaggle.com', 'https://*.kaggle.net'],
        'script-src': ["'self'", "'wasm-unsafe-eval'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'worker-src': ["'self'", 'blob:'],
        'media-src': ["'self'", 'blob:'],
      },
    },
    crossOriginEmbedderPolicy: false,
    // OSM tile usage policy requires a Referer; send only the origin cross-site.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 1500, standardHeaders: true, legacyHeaders: false }));
  app.use(sessionMiddleware(db));

  app.use('/api', openRoutes(db));
  app.use('/api/auth', authRoutes(db));
  app.use('/api/listings', marketRoutes(db));
  app.use('/api/partner', partnerRoutes(db));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api', citizenRoutes(db));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  if (serveClient) {
    const dist = path.resolve(__dirname, '../dist');
    if (fs.existsSync(dist)) {
      app.use(express.static(dist, { index: false, maxAge: '7d', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
      app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
    } else {
      app.get('/', (_req, res) => res.type('text').send('RecyclingHub API is running. Build the client with `npm run build` or run `npm run dev`.'));
    }
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.too.large' ? 413 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on our side' : err.message });
  });

  return app;
}
