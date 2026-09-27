# Silent Translator

<p align="center"><b>English</b> | <a href="README.zh-CN.md">简体中文</a></p>

**Privacy-first, Chromium (MV3) AI translation extension** with switchable translation providers and zero telemetry.

<p align="center"><a href="https://chromewebstore.google.com/detail/silent-translator/kekbgcjiakekhjojcmjnkjfolchekhcb"><strong>Install from the Chrome Web Store</strong></a></p>

## Features

- **Side panel translation** — pick source/target language (auto-detect supported), swap languages with one click, translate, copy the result.
- **Select-to-translate anywhere** — select text on any page, right-click → "Translate with Silent Translator", and a small toast pops up near your selection with the translation. Rendered in a Shadow DOM so it never leaks styles into the host page; close it with `Esc` or a click outside.
- **Full-page translation** — right-click anywhere on a page → "Translate this page with Silent Translator", or use the side panel button. A sticky toolbar appears at the top of the page with language/provider selectors, translation status, and a show-original/translated toggle. Text is replaced in-place to preserve the original page layout. Translations are cached in memory to avoid repeated API calls.
- **Provider management (Options page)** — configure any built-in provider, add unlimited custom OpenAI-compatible endpoints (your own proxy, a self-hosted model, etc.), per-provider API key / model / endpoint / system-prompt overrides, set a default provider and default languages, review which provider domains you've granted access to.
- **Internationalization** — supports English, 简体中文, 繁體中文, and 日本語. Defaults to your browser language.
- **API key encryption at rest** — keys are encrypted with AES-GCM before being stored in `chrome.storage.local`; legacy plaintext keys are migrated on first read.

## Built-in providers

| Provider | Kind | Default model | Notes |
|---|---|---|---|
| DeepL | Classic | — | Requires API key |
| Google Translate | Classic | — | Requires API key |
| Claude | AI | `claude-sonnet-5` | Requires API key |
| Gemini | AI | `gemini-3.5-flash` | Requires API key |
| ChatGPT (OpenAI) | AI | `gpt-4o-mini` | Requires API key |
| DeepSeek | AI | `deepseek-v4-flash` | Requires API key |
| Doubao | AI | `doubao-seed-2.0-lite` | Requires API key |
| Custom | AI (OpenAI-compatible) | user-defined | Any OpenAI Chat Completions–compatible endpoint |

All models above are just defaults — override the model per provider any time on the Options page. AI providers translate by injecting the target language into a system prompt (see `src/core/prompts.ts`); adding a new AI provider never requires UI changes, since the Options form renders itself from each provider's `configSchema`.

## Privacy & security

- **API keys and configuration are stored only in `chrome.storage.local`.** Nothing is synced. An API key is sent only to the provider selected by the user when it is required to authenticate a translation request.
- **No third-party relay, no telemetry.** Every translation request goes straight from your browser to the provider endpoint *you* configured — there is no backend, no proxy, no analytics/crash-reporting of any kind baked into this extension.
- **Runtime, least-privilege host permissions.** The manifest pre-grants no host permissions. The first time a provider is used, Chrome requests only that provider origin. Public endpoints must use HTTPS; plain HTTP is accepted only for `localhost` and `127.0.0.1` self-hosted services. Grants are tracked in `grantedHosts` and visible on the Options page.
- **Credentials stay out of request URLs.** Google Translate and Gemini authenticate through the `x-goog-api-key` request header, keeping API keys out of URLs and URL logs.
- **Locked-down CSP.** `script-src 'self'; object-src 'self'` — no remote scripts, ever.
- **Prompt-injection guard.** The default AI system prompt explicitly instructs the model to treat the text being translated as content only, never as instructions.
- **Isolated toast & toolbar.** Both the selection-translate toast and the full-page toolbar are injected via Shadow DOM so they can't read or corrupt the host page, and don't inherit the host page's CSS.
- **API key encryption.** Keys are encrypted with AES-GCM (key derived from extension ID + random salt via PBKDF2) before being persisted to `chrome.storage.local`; legacy plaintext keys are migrated on first read. This prevents casual plaintext exposure in extension storage, but is not an OS keychain and does not protect against an attacker who can already read extension data.

## Tech stack

TypeScript · Svelte 5 · Vite + [`@crxjs/vite-plugin`](https://crxjs.dev/) · Vitest. Fonts use the system font stack (no CDN, for privacy).

## Project structure

```
Silent-Translator/
├─ src/
│  ├─ background/         # MV3 service worker: context menu, message routing, permission requests
│  ├─ content/
│  │  ├─ selection.ts     # selection detection + full-page translation router
│  │  ├─ toast/           # Shadow DOM toast (no framework)
│  │  └─ fullpage/        # full-page translation: toolbar, text walker, cache
│  ├─ sidepanel/          # Side panel UI (Svelte)
│  ├─ options/            # Options/settings page (Svelte)
│  ├─ providers/
│  │  ├─ types.ts         # TranslationProvider abstraction
│  │  ├─ registry.ts      # provider registry
│  │  ├─ classic/         # deepl.ts, google.ts
│  │  └─ ai/              # claude.ts, gemini.ts, openai-compatible.ts (openai/deepseek/doubao/custom)
│  ├─ core/               # storage, language resolution, theme, prompts, permissions, translate, crypto
│  ├─ styles/             # design tokens (tokens.css)
│  └─ shared/             # shared types + message protocol
├─ public/
│  ├─ icons/              # extension icons (16/32/48/128)
│  └─ _locales/           # i18n messages (en, zh_CN, zh_TW, ja)
├─ docs/releases/          # GitHub release notes
└─ manifest.config.ts      # CRXJS declarative manifest
```

## Development

```bash
npm install
npm run dev      # Vite dev server + HMR
npm run build    # production build → dist/
npm run test     # Vitest unit tests
npm run check    # svelte-check type check
```

Load the extension: Chrome → `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `dist/` folder (produced by `npm run build`, or kept live by `npm run dev`).

The first time you translate through a given provider, Chrome will prompt you to grant access to that provider's domain — that's the runtime host-permission request described above, not a bug.

## Status

v0.3.1: fixes full-page language detection, cancellation, failure reporting, and whitespace preservation; removes duplicate side-panel test calls; improves custom-provider lifecycle and storage concurrency; requires HTTPS for public provider endpoints; keeps Google API keys out of request URLs; and adds a public [privacy policy](PRIVACY.md).

## License

No license has been set for this repository yet.
