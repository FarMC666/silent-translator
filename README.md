# Silent Translator

Privacy-first Chromium (MV3) AI translation extension with **switchable translation providers** — DeepL / Google Translate alongside Claude / Gemini / ChatGPT / DeepSeek / Doubao, with customizable System Prompts.

- All API keys & config live only in `chrome.storage.local`.
- No third-party relay, **no telemetry** — requests go straight from your browser to the provider endpoint you configure.

See [docs/PLAN.md](docs/PLAN.md) for the full technical plan (§1–§14). All UI/UX decisions are grounded in the local `ui-ux-pro-max` skill and traceable via section references.

## Tech stack

TypeScript · Svelte 5 · Vite + @crxjs/vite-plugin · Vitest. Fonts use the system stack (no CDN, for privacy).

## Development

```bash
npm install
npm run dev      # Vite dev server + HMR (load dist/ as an unpacked extension)
npm run build    # production build → dist/
npm run test     # Vitest unit tests
npm run check    # svelte-check type check
```

Load the built extension: Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → select `dist/`.

## Milestones

M1 基础架构 → M2 传统翻译 → M3 AI 翻译 → M4 侧边栏 UI → M5 划词 Toast → M6 设置页. See [docs/PLAN.md §12](docs/PLAN.md).

> **Note:** `public/icons/` needs 16/32/48/128 PNGs before a production load. Placeholder step tracked in M1.
