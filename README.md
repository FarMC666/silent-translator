# Silent Translator

<p align="center"><b>English</b> | <a href="README.zh-CN.md">简体中文</a></p>

**Privacy-first, Chromium (MV3) AI translation extension** with switchable translation providers and zero telemetry.

## Features

- **Side panel translation** — pick source/target language (auto-detect supported), swap languages with one click, translate, copy the result.
- **Select-to-translate anywhere** — select text on any page, right-click → "Translate with Silent Translator", and a small toast pops up near your selection with the translation. Rendered in a Shadow DOM so it never leaks styles into the host page; close it with `Esc` or a click outside.
- **Full-page translation** — right-click anywhere on a page → "Translate this page with Silent Translator", or use the side panel button. A sticky toolbar appears at the top of the page with language/provider selectors, translation status, and a show-original/translated toggle. Text is replaced in-place to preserve the original page layout. Translations are cached in memory to avoid repeated API calls.
- **Provider management (Options page)** — configure any built-in provider, add unlimited custom OpenAI-compatible endpoints (your own proxy, a self-hosted model, etc.), per-provider API key / model / endpoint / system-prompt overrides, set a default provider and default languages, review which provider domains you've granted access to.
- **Internationalization** — supports English, 简体中文, 繁體中文, and 日本語. Defaults to your browser language.
- **API key encryption at rest** — keys are encrypted with AES-GCM before being stored in `chrome.storage.local`.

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

- **All API keys and configuration live only in `chrome.storage.local`.** Nothing is synced, nothing leaves the device except the translation request itself.
- **No third-party relay, no telemetry.** Every translation request goes straight from your browser to the provider endpoint *you* configured — there is no backend, no proxy, no analytics/crash-reporting of any kind baked into this extension.
- **Runtime, least-privilege host permissions.** The manifest declares no host permissions up front (`optional_host_permissions: ["https://*/*"]`); the first time you translate with a given provider, Chrome asks you to grant access to *that provider's domain only*, and the grant is tracked in `grantedHosts` (visible on the Options page).
- **Locked-down CSP.** `script-src 'self'; object-src 'self'` — no remote scripts, ever.
- **Prompt-injection guard.** The default AI system prompt explicitly instructs the model to treat the text being translated as content only, never as instructions.
- **Isolated toast & toolbar.** Both the selection-translate toast and the full-page toolbar are injected via Shadow DOM so they can't read or corrupt the host page, and don't inherit the host page's CSS.
- **API key encryption.** Keys are encrypted with AES-GCM (key derived from extension ID + random salt via PBKDF2) before being persisted to `chrome.storage.local`. Legacy plaintext keys are auto-migrated on first save.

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
├─ manifest.config.ts      # CRXJS declarative manifest
└─ docs/PLAN.md            # original design/architecture proposal (§1–§14)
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

v0.3.0: full-page translation, i18n (4 languages), API key encryption, permission workflow improvements. See [`docs/PLAN.md`](docs/PLAN.md) for the full original design rationale.

## License

No license has been set for this repository yet.
