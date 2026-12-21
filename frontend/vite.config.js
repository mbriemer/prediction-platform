import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001,
    // In production the backend serves the built frontend, so both share one
    // origin. This does the same during development.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
