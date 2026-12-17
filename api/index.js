// Vercel serverless entry point. vercel.json rewrites every /api/* request here;
// the built React app in dist/ is served by Vercel as static files.
// Configure DATABASE_URL, HINDSIGHT_API_URL, HINDSIGHT_API_KEY and
// HINDSIGHT_BANK_PREFIX in Vercel → Project → Settings → Environment Variables.
import { createApp } from '../server/app.js';
import { createStore } from '../server/store.js';

export function createHandler(makeStore = () => createStore({ poolSize: 3 }), options = {}) {
  let ready; // reused across invocations while the function instance stays warm
  return async function handler(req, res) {
    ready ??= makeStore().then((store) => createApp(store, { behindProxy: true, ...options }));
    try {
      const app = await ready;
      return app(req, res);
    } catch (error) {
      ready = undefined; // retry the connection on the next request
      console.error('HiveMind API failed to start:', error.message);
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          error: process.env.DATABASE_URL
            ? 'The server could not connect to the database. Please try again shortly.'
            : 'The server is missing DATABASE_URL. Add it in Vercel → Settings → Environment Variables, then redeploy.',
        }),
      );
    }
  };
}

export default createHandler();
