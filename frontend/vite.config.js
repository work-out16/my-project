import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API runs on port 5000; the proxy lets the browser use same-origin URLs.
const backend = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:5000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/uploads': { target: backend, changeOrigin: true },
    },
  },
  preview: { host: '0.0.0.0', port: 4173 },
});
