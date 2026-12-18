import express from 'express';
import path from 'node:path';

// Serves a built frontend (frontend/dist) from this Express app, with
// client-side routes falling back to index.html. API routes are unaffected.
export function serveFrontend(app, dist) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  return app;
}
