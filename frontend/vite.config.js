import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, /api requests go to the backend on port 3000.
// In production, vercel.json (repository root) forwards /api to the Render backend.
export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist' },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.API_URL || 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
});
