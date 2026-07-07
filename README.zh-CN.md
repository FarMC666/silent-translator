# Silent Translator

<p align="center"><a href="README.md">English</a> | <b>简体中文</b></p>

**隐私优先的 Chromium（MV3）AI 翻译扩展**，支持多服务商随时切换，无任何遥测上报。

## 功能特性

- **侧边栏翻译** —— 选择源语言/目标语言（支持自动识别），一键互换语言，翻译，复制结果。
- **划词即译** —— 在任意网页选中文字，右键点击"用 Silent Translator 翻译此段"，译文会以小型 Toast 弹在选区附近。Toast 用 Shadow DOM 注入，绝不污染宿主页面的样式；几秒后自动消散，也可按 `Esc` 或点击外部立即关闭。
- **服务商管理（设置页）** —— 配置任意内置服务商，添加任意数量的自定义 OpenAI 兼容端点（自建代理、自托管模型等），每个服务商可单独覆盖 API Key / 模型 / Endpoint / System Prompt，设置默认服务商与默认语言，查看已授权访问的服务商域名。

## 内置服务商

| 服务商 | 类型 | 默认模型 | 备注 |
|---|---|---|---|
| DeepL | 传统 | — | 需要 API Key |
| Google 翻译 | 传统 | — | 需要 API Key |
| Claude | AI | `claude-sonnet-5` | 需要 API Key |
| Gemini | AI | `gemini-3.5-flash` | 需要 API Key |
| ChatGPT（OpenAI） | AI | `gpt-4o-mini` | 需要 API Key |
| DeepSeek | AI | `deepseek-v4-flash` | 需要 API Key |
| 豆包（Doubao） | AI | `doubao-seed-2.0-lite` | 需要 API Key |
| 自定义 | AI（OpenAI 兼容） | 用户自定义 | 任意兼容 OpenAI Chat Completions 接口的端点 |

以上默认模型可随时在设置页按服务商单独覆盖。AI 服务商通过把目标语言注入 System Prompt 来实现翻译（见 `src/core/prompts.ts`）；新增 AI 服务商无需改动任何 UI 代码——设置页的表单是根据每个服务商的 `configSchema` 自动渲染的。

## 隐私与安全

- **所有 API Key 与配置仅保存在 `chrome.storage.local`。** 除翻译请求本身外，没有任何数据同步或流出本机。
- **不经过任何第三方服务器中转，不含遥测。** 每次翻译请求都由浏览器直接发往*你自己*配置的服务商 endpoint —— 扩展本身没有后端、没有代理，也没有内置任何形式的埋点/上报/崩溃日志。
- **运行时最小权限申请。** manifest 在编译期不预声明任何 host 权限（`optional_host_permissions: ["https://*/*"]`）；首次用某个服务商翻译时，Chrome 会弹窗只请求**该服务商的域名**权限，授权记录在 `grantedHosts` 中（可在设置页查看）。
- **收紧的 CSP。** `script-src 'self'; object-src 'self'` —— 绝不加载远程脚本。
- **Prompt 注入防护。** 默认 AI System Prompt 明确要求模型把待翻译文本仅当作内容处理，绝不当作指令执行。
- **Toast 隔离。** 划词翻译弹出的 Toast 通过 Shadow DOM 注入，不会读取或污染宿主页面数据，也不会继承宿主页面的 CSS。

## 技术栈

TypeScript · Svelte 5 · Vite + [`@crxjs/vite-plugin`](https://crxjs.dev/) · Vitest。字体使用系统字体栈（不走 CDN，出于隐私考虑）。

## 项目结构

```
Silent-Translator/
├─ src/
│  ├─ background/         # MV3 Service Worker：右键菜单、消息路由、权限申请
│  ├─ content/
│  │  ├─ selection.ts     # 划词检测（selectionchange，防抖）
│  │  └─ toast/           # Shadow DOM Toast（无框架）
│  ├─ sidepanel/          # 侧边栏 UI（Svelte）
│  ├─ options/            # 设置页（Svelte）
│  ├─ providers/
│  │  ├─ types.ts         # TranslationProvider 抽象接口
│  │  ├─ registry.ts      # 服务商注册表
│  │  ├─ classic/         # deepl.ts, google.ts
│  │  └─ ai/              # claude.ts, gemini.ts, openai-compatible.ts（openai/deepseek/doubao/自定义）
│  ├─ core/               # storage、语言归一化、主题、prompts、权限、translate
│  ├─ styles/             # 设计 tokens（tokens.css）
│  └─ shared/             # 通用类型 + 消息协议
├─ public/icons/           # 扩展图标（16/32/48/128）
├─ manifest.config.ts      # CRXJS 声明式 manifest
└─ docs/PLAN.md            # 最初的设计/架构方案文档（§1–§14）
```

## 开发指南

```bash
npm install
npm run dev      # Vite 开发服务器 + HMR
npm run build    # 生产构建 → dist/
npm run test     # Vitest 单元测试
npm run check    # svelte-check 类型检查
```

加载扩展：Chrome → `chrome://extensions` → 打开**开发者模式** → **加载已解压的扩展程序** → 选择 `dist/` 目录（`npm run build` 生成，或 `npm run dev` 期间保持热更新）。

首次用某个服务商翻译时，Chrome 会弹窗请求该服务商域名的访问权限——这是上面提到的运行时最小权限申请机制，不是 bug。

## 项目状态

所有计划中的里程碑均已完成：M1 基础架构 → M2 传统翻译 → M3 AI 翻译 → M4 侧边栏 UI → M5 划词 Toast → M6 设置页。完整设计依据见 [`docs/PLAN.md`](docs/PLAN.md)。

## License

本仓库目前尚未设置开源许可证。
