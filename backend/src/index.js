import dotenv from 'dotenv';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { createApp } from './app.js';
import { serveFrontend } from './static.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Read backend/.env wherever the server is started from. On Render there is no
// .env file; its Environment settings are used instead.
dotenv.config({ path: path.join(here, '..', '.env'), quiet: true });

if (process.env.MEMORY_PROVIDER && process.env.MEMORY_PROVIDER !== 'hindsight')
  throw new Error(
    'Local memory mode has been removed. Remove MEMORY_PROVIDER or set it to hindsight.',
  );

// Open the port first, then connect to the database. If the database is slow or
// unreachable, the server still answers (with a clear JSON error) instead of
// leaving visitors waiting, and keeps retrying in the background.
let app = null;
let startupError = 'The server is starting up. Please try again in a few seconds.';
const RETRY_MS = 10000;
async function connect() {
  try {
    const store = await createStore();
    app = createApp(store);
    console.log('Connected to PostgreSQL. HiveMind API is fully ready.');
    process.once('beforeExit', () => store.close());
  } catch (error) {
    const reason = error.message.replace(/\.$/, '');
    startupError = `The server cannot reach its database yet (${reason}). Retrying automatically.`;
    console.error(`Database connection failed: ${reason}. Retrying in ${RETRY_MS / 1000}s.`);
    setTimeout(connect, RETRY_MS);
  }
}

const dist = path.resolve(here, '../../frontend/dist');
const front = express();
front.disable('x-powered-by');
// Optional: serve a built frontend from the same process (npm start at the
// repository root). On Render the frontend is hosted separately on Vercel.
if (process.env.SERVE_FRONTEND === '1' && existsSync(dist)) {
  serveFrontend(front, dist);
} else {
  front.get('/', (_req, res) =>
    res.json({ name: 'HiveMind API', ok: true, ready: !!app, health: '/api/health' }),
  );
}
const server = express()
  .disable('x-powered-by')
  .use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      if (app) return app(req, res, next);
      return res.status(503).json({ ok: false, error: startupError });
    }
    return front(req, res, next);
  })
  .listen(
    Number(process.env.PORT || 3000),
    // Render routes traffic to 0.0.0.0 (always, even if HOST was copied from a
    // local .env); locally, listen on loopback only unless HOST says otherwise.
    process.env.RENDER ? '0.0.0.0' : process.env.HOST || '127.0.0.1',
    () => {
      console.log(`HiveMind API is listening on port ${server.address().port}.`);
      connect();
    },
  );
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => server.close(() => process.exit(0)));
