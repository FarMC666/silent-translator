# Silent Translator

<p align="center"><a href="README.md">English</a> | <b>简体中文</b></p>

**隐私优先的 Chromium（MV3）AI 翻译扩展**，支持多服务商随时切换，无任何遥测上报。

<p align="center"><a href="https://chromewebstore.google.com/detail/silent-translator/kekbgcjiakekhjojcmjnkjfolchekhcb"><strong>前往 Chrome 应用商店安装</strong></a></p>

## 功能特性

- **侧边栏翻译** —— 选择源语言/目标语言（支持自动识别），一键互换语言，翻译，复制结果。
- **划词即译** —— 在任意网页选中文字，右键点击"用 Silent Translator 翻译此段"，译文会以小型 Toast 弹在选区附近。Toast 用 Shadow DOM 注入，绝不污染宿主页面的样式；可按 `Esc` 或点击外部关闭。
- **全页翻译** —— 在页面任意位置右键 →「用 Silent Translator 翻译此页面」，或使用侧边栏按钮。页面顶部出现浮动工具栏，包含语言/服务商选择器、翻译状态、显示原文/译文切换。译文直接替换原文内容，保持页面原有布局。翻译结果缓存在内存中，避免重复调用 API。
- **服务商管理（设置页）** —— 配置任意内置服务商，添加任意数量的自定义 OpenAI 兼容端点（自建代理、自托管模型等），每个服务商可单独覆盖 API Key / 模型 / Endpoint / System Prompt，设置默认服务商与默认语言，查看已授权访问的服务商域名。
- **国际化** —— 支持 English、简体中文、繁體中文、日本語四种界面语言，默认跟随浏览器语言。
- **API Key 加密存储** —— 使用 AES-GCM 加密后存入 `chrome.storage.local`，密钥从扩展 ID + 随机盐通过 PBKDF2 派生。旧版本明文 Key 会在首次读取时迁移加密。

## 内置服务商

| 服务商 | 类型 | 默认模型 | 备注 |
|---|---|---|---|
| DeepL | 传统 | — | 需要 API Key |
| Google Translate | 传统 | — | 需要 API Key |
| Claude | AI | `claude-sonnet-5` | 需要 API Key |
| Gemini | AI | `gemini-3.5-flash` | 需要 API Key |
| ChatGPT（OpenAI） | AI | `gpt-4o-mini` | 需要 API Key |
| DeepSeek | AI | `deepseek-v4-flash` | 需要 API Key |
| Doubao（豆包） | AI | `doubao-seed-2.0-lite` | 需要 API Key |
| 自定义 | AI（OpenAI 兼容） | 用户自定义 | 任意兼容 OpenAI Chat Completions 接口的端点 |

以上默认模型可随时在设置页按服务商单独覆盖。AI 服务商通过把目标语言注入 System Prompt 来实现翻译（见 `src/core/prompts.ts`）；新增 AI 服务商无需改动任何 UI 代码——设置页的表单是根据每个服务商的 `configSchema` 自动渲染的。

## 隐私与安全

- **所有 API Key 与配置仅保存在 `chrome.storage.local`。** 数据不会同步；只有在翻译请求需要鉴权时，API Key 才会发送给用户选择的服务商。
- **不经过任何第三方服务器中转，不含遥测。** 每次翻译请求都由浏览器直接发往*你自己*配置的服务商 endpoint —— 扩展本身没有后端、没有代理，也没有内置任何形式的埋点/上报/崩溃日志。
- **运行时最小权限申请。** manifest 不预授予任何 host 权限；首次使用服务商时，Chrome 只请求对应的服务商域名，并把授权记录在 `grantedHosts` 中。公网端点必须使用 HTTPS；HTTP 仅允许用于 `localhost` 和 `127.0.0.1` 本地自托管服务。
- **凭据不会出现在请求网址中。** Google 翻译和 Gemini 通过 `x-goog-api-key` 请求头鉴权，避免 API Key 进入网址及网址日志。
- **收紧的 CSP。** `script-src 'self'; object-src 'self'` —— 绝不加载远程脚本。
- **Prompt 注入防护。** 默认 AI System Prompt 明确要求模型把待翻译文本仅当作内容处理，绝不当作指令执行。
- **Toast 与工具栏隔离。** 划词翻译 Toast 和全页工具栏均通过 Shadow DOM 注入，不会读取或污染宿主页面数据，也不会继承宿主页面的 CSS。
- **API Key 加密。** 密钥使用 AES-GCM 加密（PBKDF2 从扩展 ID + 随机盐派生密钥）后持久化到 `chrome.storage.local`，旧版本明文 Key 在首次读取时迁移。该机制避免 Key 以明文直接出现在扩展存储中，但不替代操作系统级密钥库，也不能防御已能读取扩展数据的本地攻击者。

## 技术栈

TypeScript · Svelte 5 · Vite + [`@crxjs/vite-plugin`](https://crxjs.dev/) · Vitest。字体使用系统字体栈（不走 CDN，出于隐私考虑）。

## 项目结构

```
Silent-Translator/
├─ src/
│  ├─ background/         # MV3 Service Worker：右键菜单、消息路由、权限申请
│  ├─ content/
│  │  ├─ selection.ts     # 划词检测 + 全页翻译路由
│  │  ├─ toast/           # Shadow DOM Toast（无框架）
│  │  └─ fullpage/        # 全页翻译：工具栏、文本遍历、缓存
│  ├─ sidepanel/          # 侧边栏 UI（Svelte）
│  ├─ options/            # 设置页（Svelte）
│  ├─ providers/
│  │  ├─ types.ts         # TranslationProvider 抽象接口
│  │  ├─ registry.ts      # 服务商注册表
│  │  ├─ classic/         # deepl.ts, google.ts
│  │  └─ ai/              # claude.ts, gemini.ts, openai-compatible.ts（openai/deepseek/doubao/自定义）
│  ├─ core/               # storage、语言归一化、主题、prompts、权限、translate、crypto
│  ├─ styles/             # 设计 tokens（tokens.css）
│  └─ shared/             # 通用类型 + 消息协议
├─ public/
│  ├─ icons/              # 扩展图标（16/32/48/128）
│  └─ _locales/           # i18n 翻译文件（en, zh_CN, zh_TW, ja）
├─ docs/releases/          # GitHub Release 发布说明
└─ manifest.config.ts      # CRXJS 声明式 manifest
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

v0.3.1：修复整页翻译的语言判断、取消与失败状态、空白保留；消除侧边栏重复测试请求；改进自定义服务商生命周期与存储并发；强制公网服务商端点使用 HTTPS；避免 Google API Key 出现在请求网址中；并新增公开的[隐私政策](PRIVACY.md)。

## License

本仓库目前尚未设置开源许可证。
