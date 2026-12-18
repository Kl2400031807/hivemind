import 'dotenv/config';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { createApp } from './app.js';
import { serveFrontend } from './static.js';

if (process.env.MEMORY_PROVIDER && process.env.MEMORY_PROVIDER !== 'hindsight')
  throw new Error(
    'Local memory mode has been removed. Remove MEMORY_PROVIDER or set it to hindsight.',
  );
const store = await createStore();
const app = createApp(store);
// Optional: serve a built frontend from the same server (handy for a single
// local process). On Render the frontend is hosted separately on Vercel.
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '../../frontend/dist');
const frontend = process.env.SERVE_FRONTEND === '1' && existsSync(dist);
if (frontend) serveFrontend(app, dist);
else
  app.get('/', (_req, res) => res.json({ name: 'HiveMind API', ok: true, health: '/api/health' }));

const port = Number(process.env.PORT || 3000);
// Render routes traffic to 0.0.0.0 (always, even if HOST was copied from a
// local .env); locally, listen on loopback only unless HOST says otherwise.
const host = process.env.RENDER ? '0.0.0.0' : process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () =>
  console.log(`HiveMind API is ready at http://localhost:${port} (PostgreSQL + Hindsight Cloud)`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(async () => {
      await store.close();
      process.exit(0);
    }),
  );
