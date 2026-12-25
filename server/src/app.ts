import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { studentRouter } from './routes/student.js';
import { teacherRouter } from './routes/teacher.js';
import { publicTextbookDownloadRouter } from './routes/textbooks.js';

export const app = express();

app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(cors({ origin: config.corsOrigin, exposedHeaders: ['Content-Type', 'Content-Range', 'Accept-Ranges'] }));
app.use(compression());

// A reading lesson is allowed up to 50 pages of 20,000 characters, which with
// accented French text and JSON overhead outgrows the default limit. Content
// routes get room for that; the first parser to see a request wins, so this
// must be registered before the general one.
app.use('/api/teacher/content', express.json({ limit: '5mb' }));
app.use(express.json({ limit: '1mb' }));

app.use('/api', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/textbooks', publicTextbookDownloadRouter);
app.use('/api/teacher', teacherRouter);
app.use('/api/student', studentRouter);

const notFound: express.RequestHandler = (_req, res) => {
  res.status(404).json({ error: 'Not found' });
};
app.use('/api', notFound);

if (process.argv.includes('--serve-site')) {
  const site = fileURLToPath(new URL('../../dist/', import.meta.url));
  if (!existsSync(join(site, 'index.html'))) {
    throw new Error('Website build missing. Run npm run build:self-hosted from the repository root.');
  }
  app.use(express.static(site, {
    setHeaders(res, filePath) {
      if (filePath.includes(`${join('dist', 'assets')}`) || filePath.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  }));
} else {
  app.get('/', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html><head><meta charset="utf-8"><title>French Classroom Server</title></head>
<body style="font-family: system-ui, sans-serif; max-width: 32rem; margin: 4rem auto; padding: 0 1.5rem; color: #222;">
  <h1>✅ French Classroom Server is running</h1>
  <p>This is an API server for Bonjour Survival's classroom feature — it has no pages of its own.</p>
  <p>If you're a teacher or student, go back to the main site and use the <strong>Connect to a Class</strong> screen, pasting in this server's address.</p>
  <p><a href="/api/health">/api/health</a> for a machine-readable status check.</p>
</body></html>`);
  });
}

app.use(notFound);

const CLIENT_ERROR_MESSAGES: Record<number, string> = {
  400: 'Malformed request body',
  413: 'Request body too large',
};

function clientErrorStatus(err: unknown): number | null {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : null;
}

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const status = clientErrorStatus(err);
  if (status) {
    res.status(status).json({ error: CLIENT_ERROR_MESSAGES[status] ?? 'Bad request' });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});
