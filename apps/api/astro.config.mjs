import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

// Astro dipakai sebagai server API (SSR + endpoint /api/*).
export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: { port: 4321 },
  vite: { ssr: { noExternal: ['@shop/shared', '@shop/core'] } },
});
