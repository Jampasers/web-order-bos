import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    allowedHosts: ['toko.dankastur.com'],
    proxy: { '/api': 'http://localhost:4321' },
  },
});
