import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { crx } from '@crxjs/vite-plugin';
import { fileURLToPath, URL } from 'node:url';
import manifest from './manifest.config';

/** Strip modulepreload links from HTML — they cause "cross-world extension
 *  resource mismatch" warnings in Chrome extension pages. */
function stripModulePreload() {
  return {
    name: 'strip-modulepreload',
    enforce: 'post' as const,
    transformIndexHtml(html: string) {
      return html.replace(/<link[^>]*rel="modulepreload"[^>]*>/g, '');
    },
  };
}

export default defineConfig({
  plugins: [svelte(), crx({ manifest }), stripModulePreload()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: 'esnext',
    // Release bundles should not expose source maps as web-accessible resources.
    sourcemap: false,
    modulePreload: { polyfill: false },
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: { port: 5173 },
  },
});
