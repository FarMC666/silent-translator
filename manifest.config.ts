import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json';

/**
 * MV3 manifest — see docs/PLAN.md §4.
 *
 * Privacy posture (§11):
 * - No `webRequest`, no full `tabs`, no analytics/telemetry permissions.
 * - `host_permissions` is intentionally EMPTY. Provider endpoints are user-defined
 *   and unknown at build time, so HTTPS origins are requested individually at
 *   runtime via `chrome.permissions.request` (§14.6 decision). Plain HTTP is
 *   restricted to explicit loopback hosts for local/self-hosted services.
 * - CSP forbids remote scripts; fonts/icons are bundled locally (no CDN).
 */
export default defineManifest({
  manifest_version: 3,
  name: '__MSG_appName__',
  version: pkg.version,
  description: '__MSG_appDescription__',
  default_locale: 'en',

  icons: {
    16: 'public/icons/icon-16.png',
    32: 'public/icons/icon-32.png',
    48: 'public/icons/icon-48.png',
    128: 'public/icons/icon-128.png',
  },

  action: {
    default_title: 'Silent Translator',
    default_icon: {
      16: 'public/icons/icon-16.png',
      32: 'public/icons/icon-32.png',
      48: 'public/icons/icon-48.png',
      128: 'public/icons/icon-128.png',
    },
  },

  background: {
    service_worker: 'src/background/service-worker.ts',
    type: 'module',
  },

  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/selection.ts'],
      run_at: 'document_idle',
    },
  ],

  side_panel: {
    default_path: 'src/sidepanel/index.html',
  },

  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },

  permissions: ['storage', 'contextMenus', 'sidePanel'],

  // Empty at build time — origins are granted per provider at runtime. Public
  // endpoints must use HTTPS; HTTP is available only for local loopback services.
  optional_host_permissions: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],

  content_security_policy: {
    extension_pages: "script-src 'self'; object-src 'self'",
  },
});
