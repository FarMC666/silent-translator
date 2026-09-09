# Silent Translator Privacy Policy / 隐私政策

**Effective date / 生效日期: September 9, 2026 / 2026 年 9 月 9 日**

[English](#english) · [简体中文](#简体中文)

## English

Silent Translator is a browser extension that translates text only when the user explicitly requests it. This policy explains what data the extension handles, why it is needed, and where it goes.

### Data handled

Silent Translator may handle:

- Text that the user enters, selects, or explicitly asks the extension to translate, including visible website content and, if selected by the user, personal communications.
- Translation settings such as source and target languages, theme, selected provider, custom endpoint, model, and system prompt.
- API keys supplied by the user for translation providers.
- Provider origins that the user has granted the extension permission to access.

Silent Translator does not collect browsing history, location, financial information, health information, or user activity for analytics or advertising.

### How data is used

Text is processed only to perform a translation requested by the user. The text and the authentication information required for that request are sent directly from the browser to the translation provider or custom endpoint selected by the user. Settings are used only to configure the extension and its translation requests.

### Storage and retention

Settings, granted provider origins, and API keys are stored locally in `chrome.storage.local` and are not synchronized through Chrome Sync. API keys are encrypted with AES-GCM before being persisted. Translation results are kept only in memory for the active session or page and are not stored by Silent Translator in an operator-controlled database.

Users can remove saved API keys and provider settings in the extension's Options page. Uninstalling the extension or clearing its extension data removes locally stored data.

### Data sharing and third-party services

Silent Translator has no developer-operated relay or analytics backend. Data is disclosed only to the provider or custom endpoint chosen by the user when necessary to complete a requested translation. Those services process data under their own privacy policies and terms.

Silent Translator does not sell user data, use it for advertising, creditworthiness, or unrelated profiling, or allow the developer to read translated content. Data is not transferred to other parties except as required by law or to protect users and the service from security threats.

### Security

Public provider endpoints must use HTTPS. Plain HTTP is accepted only for local services hosted at `localhost` or `127.0.0.1`. Google Translate and Gemini API keys are sent in authentication headers rather than request URLs. The extension does not download or execute remote code.

### Changes and contact

This policy may be updated when the extension's behavior or legal requirements change. The effective date above will be updated when material changes are published.

Questions about this policy can be sent to **farmc279@gmail.com**.

## 简体中文

Silent Translator 是一款仅在用户明确操作后翻译文本的浏览器扩展。本政策说明扩展会处理哪些数据、处理目的以及数据去向。

### 处理的数据

Silent Translator 可能处理：

- 用户输入、选择或明确要求扩展翻译的文本，包括网页可见内容；如果用户主动选择邮件或聊天文本，也可能包括个人通讯内容。
- 源语言、目标语言、主题、所选翻译服务商、自定义接口地址、模型和系统提示词等翻译设置。
- 用户为翻译服务商提供的 API Key。
- 用户已授权扩展访问的翻译服务商来源。

Silent Translator 不会为了分析或广告目的收集浏览记录、位置信息、财务信息、健康信息或用户活动。

### 数据用途

文本仅用于执行用户主动请求的翻译。完成请求所需的文本和身份验证信息会从浏览器直接发送到用户选择的翻译服务商或自定义接口。设置数据仅用于配置扩展及其翻译请求。

### 存储和保留

扩展设置、已授权的服务商来源和 API Key 保存在用户设备的 `chrome.storage.local` 中，不通过 Chrome Sync 同步。API Key 持久化前使用 AES-GCM 加密。翻译结果仅在当前会话或页面的内存中使用，Silent Translator 不会将其保存到开发者控制的数据库。

用户可以在扩展设置页删除已保存的 API Key 和服务商配置。卸载扩展或清除扩展数据会删除保存在本地的数据。

### 数据共享和第三方服务

Silent Translator 没有由开发者运营的中转或分析后端。仅在完成用户主动请求的翻译时，才会把必要数据提供给用户选择的服务商或自定义接口。这些服务将按照各自的隐私政策和服务条款处理数据。

Silent Translator 不会出售用户数据，不会将用户数据用于广告、信用评估或与翻译功能无关的用户画像，也不会允许开发者读取翻译内容。除法律要求或保护用户和服务免受安全威胁所必需的情况外，数据不会提供给其他主体。

### 安全措施

公网翻译服务商端点必须使用 HTTPS。明文 HTTP 仅允许用于位于 `localhost` 或 `127.0.0.1` 的本地服务。Google 翻译和 Gemini 的 API Key 通过鉴权请求头发送，不会放入请求网址。扩展不会下载或执行远程代码。

### 政策变更和联系方式

如果扩展行为或法律要求发生变化，本政策可能随之更新。发布重大变更时会更新本页顶部的生效日期。

如对本政策有任何疑问，请联系 **farmc279@gmail.com**。
