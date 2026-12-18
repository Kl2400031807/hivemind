// Serves the built frontend and the API from one local process on port 3000.
process.env.SERVE_FRONTEND = '1';
await import('../backend/src/index.js');
