<script lang="ts">
  // Side panel (docs/PLAN.md §5.3 / §10). M4: full translation UI.
  // Grounded in ui-ux-pro-max: single column + generous whitespace (Minimalism &
  // Swiss), one primary CTA (§4 primary-action), swap micro-rotation (§7
  // duration-timing / scale-feedback), skeleton loading (§7 loading-states),
  // visible focus (§1 focus-states), reduced-motion via tokens (§7). Provider
  // config lives in a progressive-disclosure section (§8) until M6 moves it to
  // the options page. Fields render from provider.meta.configSchema (§6).
  import { onMount } from 'svelte';
  import { getRegistry, syncCustomProviders } from '@/providers';
  import { loadState, upsertProvider, patchSettings } from '@/core/storage';
  import { resolveTargetLang, markTargetLangUserSet } from '@/core/language';
  import { translate, TranslateError } from '@/core/translate';
  import { ensureHostPermission } from '@/core/permissions';
  import { applyTheme, watchSystemTheme, type ResolvedTheme } from '@/core/theme';
  import { TARGET_LANGS, SOURCE_LANGS, labelFor, AUTO_DETECT_KEY } from '@/core/langs';
  import type { ProviderMeta } from '@/providers/types';
  import type { StoredProviderConfig, SourceLang, ThemePref } from '@/shared/types';

  const t = (name: string, substitutions?: string | string[]): string =>
    chrome.i18n.getMessage(name, substitutions) || name;

  const registry = getRegistry();
  let providers = $state<ProviderMeta[]>(registry.list());

  let providerId = $state(''); // seeded in onMount from stored default / first provider
  let config = $state<StoredProviderConfig>({ id: '' });
  let sourceLang = $state<SourceLang>('auto');
  let targetLang = $state('en');
  let input = $state('');
  let output = $state('');
  let detected = $state<string | undefined>(undefined);
  let error = $state('');
  let loading = $state(false);
  let swapped = $state(false);
  let copied = $state(false);
  let theme = $state<ThemePref>('system');
  let resolvedTheme = $state<ResolvedTheme>('light');
  let controller: AbortController | undefined;
  let sideSaved = $state(false);
  let sideError = $state('');

  const meta = $derived(registry.get(providerId)?.meta);
  const canSwap = $derived(sourceLang !== 'auto');
  const charCount = $derived(input.length);

  onMount(async () => {
    await syncCustomProviders();
    providers = registry.list();
    const state = await loadState();
    theme = state.settings.theme;
    resolvedTheme = applyTheme(theme);
    targetLang = resolveTargetLang(state.settings, navigator.language || 'en');
    sourceLang = state.settings.sourceLang ?? 'auto';
    providerId = state.settings.defaultProviderId ?? providers[0]?.id ?? '';
    loadConfigFor(providerId, state.providers);
  });

  // Live-update when the OS scheme changes while preference is 'system'.
  onMount(() => watchSystemTheme(() => theme));

  async function toggleTheme() {
    theme = resolvedTheme === 'dark' ? 'light' : 'dark';
    resolvedTheme = applyTheme(theme);
    await patchSettings({ theme });
  }

  function loadConfigFor(id: string, stored: StoredProviderConfig[]) {
    const existing = stored.find((p) => p.id === id);
    config = existing ?? { id, endpoint: registry.get(id)?.meta.defaultEndpoint };
  }

  async function onProviderChange() {
    const state = await loadState();
    loadConfigFor(providerId, state.providers);
    await patchSettings({ defaultProviderId: providerId });
  }

  async function persistConfig(testConnection = true): Promise<boolean> {
    config = { ...config, id: providerId };
    sideError = '';

    // Request host permission if API key is filled (user gesture context).
    if (config.apiKey && meta) {
      const endpoint = config.endpoint || meta.defaultEndpoint;
      if (endpoint) {
        try {
          const hasPerm = await ensureHostPermission(endpoint);
          if (!hasPerm) {
            sideError = t('errorHostNotGranted');
            return false;
          }
        } catch {
          sideError = t('errorInvalidUrl');
          return false;
        }
      }
    }

    // Save first so the SW can read the config for the test.
    await upsertProvider(config);
    await patchSettings({ defaultProviderId: providerId });

    // Test translation after saving.
    if (testConnection && config.apiKey && meta) {
      try {
        await new Promise<void>((resolve, reject) => {
          chrome.runtime.sendMessage({
            type: 'TEST_TRANSLATE',
            providerId,
            text: 'Hello',
            from: 'auto',
            to: targetLang,
          }, (response) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else if (response?.error) reject(new Error(response.error));
            else resolve();
          });
        });
      } catch (e) {
        sideError = t('errorTranslateFailed') + ': ' + (e instanceof Error ? e.message : String(e));
        return false;
      }
    }

    if (testConnection) {
      sideSaved = true;
      setTimeout(() => (sideSaved = false), 1500);
    }
    return true;
  }

  async function onTargetChange() {
    await patchSettings(markTargetLangUserSet(targetLang));
  }

  async function onSourceChange() {
    await patchSettings({ sourceLang });
  }

  async function swap() {
    if (!canSwap) return;
    swapped = !swapped; // drives the 200ms rotation
    const prevSource = sourceLang as string;
    sourceLang = targetLang;
    targetLang = prevSource;
    // Also swap the texts so the previous result becomes the new input.
    if (output) {
      [input, output] = [output, input];
      detected = undefined;
    }
    await patchSettings({ ...markTargetLangUserSet(targetLang), sourceLang });
  }

  async function doTranslate() {
    error = '';
    output = '';
    detected = undefined;
    copied = false;
    if (!input.trim()) {
      error = t('errorNoText');
      return;
    }
    controller?.abort();
    const currentController = new AbortController();
    controller = currentController;
    const ready = await persistConfig(false);
    if (!ready) {
      error = sideError;
      return;
    }
    loading = true;
    try {
      const result = await translate({
        text: input,
        providerId,
        to: targetLang,
        from: sourceLang,
        signal: currentController.signal,
      });
      output = result.text;
      detected = result.detectedSourceLang;
    } catch (e) {
      error = e instanceof TranslateError || e instanceof Error ? e.message : String(e);
    } finally {
      if (controller === currentController) loading = false;
    }
  }

  async function copyOut() {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  function openOptions() {
    chrome.runtime.openOptionsPage?.();
  }

  async function translatePage() {
    // Send message to current tab to start full-page translation.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;

    // Resolve current state for the full-page context.
    const state = await loadState();
    const targetLangVal = resolveTargetLang(state.settings, navigator.language || 'en');

    chrome.tabs.sendMessage(tab.id, {
      type: 'FULL_PAGE_TRANSLATION_READY',
      sourceLang: state.settings.sourceLang,
      targetLang: targetLangVal,
      providers: providers.map((p) => ({ id: p.id, displayName: p.displayName })),
      currentProviderId: state.settings.defaultProviderId ?? providerId,
      toolbarI18n: {
        sourceLang: t('sourceLang'),
        targetLang: t('targetLang'),
        provider: t('provider'),
        translateBtn: t('toolbarTranslate'),
        showOriginal: t('toolbarShowOriginal'),
        showTranslation: t('toolbarShowTranslation'),
        translating: t('toolbarTranslating'),
        done: t('toolbarDone'),
        error: t('toolbarError'),
        autoDetect: t('autoDetect'),
        close: t('toolbarClose'),
      },
    }).catch(() => {
      /* tab may not support full-page translation */
    });
  }
</script>

<main class="panel">
  <header class="panel__header">
    <h1 class="panel__title">{t('appName')}</h1>
    <button
      class="iconbtn"
      onclick={toggleTheme}
      aria-label={resolvedTheme === 'dark' ? t('switchToLight') : t('switchToDark')}
      title={resolvedTheme === 'dark' ? t('lightMode') : t('darkMode')}
    >
      {#if resolvedTheme === 'dark'}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2" />
          <path
            d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
            stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      {:else}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"
            stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
        </svg>
      {/if}
    </button>
  </header>

  <div class="langbar">
    <label class="langbar__sel">
      <span class="sr-only">{t('sourceLang')}</span>
      <select bind:value={sourceLang} onchange={onSourceChange} aria-label={t('sourceLang')}>
        {#each SOURCE_LANGS as l (l.code)}
          <option value={l.code}>{l.code === 'auto' ? t(AUTO_DETECT_KEY) : l.label}</option>
        {/each}
      </select>
    </label>

    <button
      class="swap"
      class:swap--spun={swapped}
      onclick={swap}
      disabled={!canSwap}
      aria-label={t('swapLang')}
      title={canSwap ? t('swapLangShort') : t('swapDisabled')}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M7 4v13M7 4L4 7M7 4l3 3M17 20V7M17 20l3-3M17 20l-3-3"
          stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <label class="langbar__sel">
      <span class="sr-only">{t('targetLang')}</span>
      <select bind:value={targetLang} onchange={onTargetChange} aria-label={t('targetLang')}>
        {#each TARGET_LANGS as l (l.code)}
          <option value={l.code}>{l.label}</option>
        {/each}
      </select>
    </label>
  </div>

  <div class="io-wrap">
    <textarea
      class="io"
      bind:value={input}
      placeholder={t('inputPlaceholder')}
      rows="5"
      aria-label={t('inputPlaceholder')}
    ></textarea>
    <span class="io__count">{charCount}</span>
  </div>

  <label class="provider">
    <span class="provider__label">{t('provider')}</span>
    <select bind:value={providerId} onchange={onProviderChange} aria-label={t('translateProvider')}>
      {#each providers as p (p.id)}
        <option value={p.id}>{p.displayName}</option>
      {/each}
    </select>
  </label>

  <button class="cta" onclick={doTranslate} disabled={loading}>
    {loading ? t('translating') : t('translate')}
  </button>

  <button class="ghost" onclick={translatePage}>
    {t('translateCurrentPage')}
  </button>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  {#if loading}
    <div class="skeleton" aria-hidden="true">
      <span></span><span></span><span class="short"></span>
    </div>
  {:else if output}
    <section class="result" aria-live="polite">
      {#if detected}
        <p class="result__meta">{t('detectedLang').replace('$LANG$', detected === 'auto' ? t(AUTO_DETECT_KEY) : labelFor(detected))}</p>
      {/if}
      <div class="result__text">{output}</div>
      <button class="ghost" onclick={copyOut}>{copied ? t('copied') : t('copy')}</button>
    </section>
  {/if}

  <details class="config">
    <summary>{t('providerConfig')}</summary>
    <p class="config__hint">
      {t('fullSettingsInOptions')}
      <button class="linkbtn" onclick={openOptions}>{t('openOptions')}</button>
    </p>
    {#if meta}
      {#each meta.configSchema as f (f.key)}
        {#if f.type !== 'textarea'}
          <label class="field">
            <span class="field__label">{f.label}{f.required ? ' *' : ''}</span>
            {#if f.type === 'select'}
              <select
                value={(config as unknown as Record<string, string>)[f.key] ?? f.options?.[0]?.value ?? ''}
                onchange={(e) =>
                  (config = { ...config, [f.key]: (e.currentTarget as HTMLSelectElement).value })}
              >
                {#each f.options ?? [] as opt (opt.value)}
                  <option value={opt.value}>{opt.label}</option>
                {/each}
              </select>
            {:else}
              <input
                type={f.type === 'password' ? 'password' : 'text'}
                placeholder={f.placeholder ?? ''}
                value={(config as unknown as Record<string, string>)[f.key] ?? ''}
                oninput={(e) =>
                  (config = { ...config, [f.key]: (e.currentTarget as HTMLInputElement).value })}
              />
            {/if}
            {#if f.helper}<span class="field__helper">{t(f.helper)}</span>{/if}
          </label>
        {/if}
      {/each}
      <button class="cta" style="margin-top:8px" onclick={() => persistConfig(true)}>
        {sideSaved ? t('saved') : t('testBeforeSave')}
      </button>
      {#if sideError}
        <p class="error" role="alert">{sideError}</p>
      {/if}
    {/if}
  </details>
</main>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    min-height: 100dvh;
    padding: var(--space-4);
  }
  .panel__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }
  .panel__title {
    margin: 0;
    font-size: var(--fs-lg);
    font-weight: var(--fw-bold);
    letter-spacing: -0.01em;
  }
  .iconbtn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    color: var(--color-muted-fg);
    background: transparent;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: color var(--dur-fast) var(--ease-out),
      border-color var(--dur-fast) var(--ease-out);
  }
  .iconbtn:hover {
    color: var(--color-primary);
    border-color: var(--color-primary);
  }

  .langbar {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--space-2);
  }
  .langbar__sel {
    display: block;
  }
  .swap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    color: var(--color-primary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: transform var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out);
  }
  .swap:hover:not(:disabled) {
    background: var(--color-bg);
  }
  .swap:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .swap--spun {
    transform: rotate(180deg);
  }

  .io-wrap {
    position: relative;
  }
  .io__count {
    position: absolute;
    right: var(--space-2);
    bottom: var(--space-2);
    font-family: var(--font-mono);
    font-size: var(--fs-xs);
    color: var(--color-muted-fg);
    font-variant-numeric: tabular-nums;
  }
  .provider {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .provider__label,
  .field__label {
    font-size: var(--fs-sm);
    font-weight: var(--fw-medium);
    color: var(--color-muted-fg);
  }

  select,
  input,
  .io {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    font: inherit;
    color: var(--color-fg);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
  }
  .io {
    resize: vertical;
    min-height: 112px;
  }

  .cta {
    padding: var(--space-3);
    font: inherit;
    font-weight: var(--fw-medium);
    color: var(--color-on-primary);
    background: var(--color-primary);
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .cta:hover:not(:disabled) {
    background: var(--color-primary-hover);
  }
  .cta:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .error {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    font-size: var(--fs-sm);
    color: var(--color-on-danger);
    background: var(--color-danger);
    border-radius: var(--radius-sm);
  }

  .skeleton {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }
  .skeleton span {
    height: 12px;
    border-radius: 4px;
    background: linear-gradient(
      90deg,
      var(--color-border) 25%,
      var(--color-bg) 50%,
      var(--color-border) 75%
    );
    background-size: 200% 100%;
    animation: shimmer 1.2s ease-in-out infinite;
  }
  .skeleton span.short {
    width: 60%;
  }
  @keyframes shimmer {
    to {
      background-position: -200% 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .skeleton span {
      animation: none;
    }
  }

  .result {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }
  .result__meta {
    margin: 0;
    font-size: var(--fs-xs);
    color: var(--color-muted-fg);
  }
  .result__text {
    white-space: pre-wrap;
    word-break: break-word;
  }
  .ghost {
    align-self: flex-start;
    padding: var(--space-1) var(--space-3);
    font: inherit;
    font-size: var(--fs-sm);
    color: var(--color-primary);
    background: transparent;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }

  .config {
    border-top: 1px solid var(--color-border);
    padding-top: var(--space-3);
  }
  .config summary {
    font-size: var(--fs-sm);
    font-weight: var(--fw-medium);
    color: var(--color-muted-fg);
    cursor: pointer;
  }
  .config__hint {
    margin: var(--space-2) 0;
    font-size: var(--fs-xs);
    color: var(--color-muted-fg);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-top: var(--space-2);
  }
  .field__helper {
    font-size: var(--fs-xs);
    color: var(--color-muted-fg);
  }
  .linkbtn {
    padding: 0;
    font: inherit;
    font-size: var(--fs-xs);
    color: var(--color-primary);
    background: none;
    border: none;
    cursor: pointer;
    text-decoration: underline;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
