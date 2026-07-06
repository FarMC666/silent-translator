<script lang="ts">
  // Side panel (docs/PLAN.md §5.3). M2: minimal but functional translation.
  // Config fields are rendered from provider.meta.configSchema (§6) so adding a
  // provider needs no UI change. Swap button / auto-detect display / skeleton
  // polish land in M4.
  import { onMount } from 'svelte';
  import { getRegistry } from '@/providers';
  import { loadState, upsertProvider, patchSettings } from '@/core/storage';
  import { resolveTargetLang, markTargetLangUserSet } from '@/core/language';
  import { translate, TranslateError } from '@/core/translate';
  import { TARGET_LANGS } from '@/core/langs';
  import type { ProviderMeta } from '@/providers/types';
  import type { StoredProviderConfig } from '@/shared/types';

  const registry = getRegistry();
  const providers: ProviderMeta[] = registry.list();

  let providerId = $state(providers[0]?.id ?? '');
  let config = $state<StoredProviderConfig>({ id: '' });
  let targetLang = $state('en');
  let input = $state('');
  let output = $state('');
  let detected = $state<string | undefined>(undefined);
  let error = $state('');
  let loading = $state(false);
  let controller: AbortController | undefined;

  const meta = $derived(registry.get(providerId)?.meta);

  onMount(async () => {
    const state = await loadState();
    targetLang = resolveTargetLang(state.settings, navigator.language || 'en');
    providerId = state.settings.defaultProviderId ?? providers[0]?.id ?? '';
    loadConfigFor(providerId, state.providers);
  });

  function loadConfigFor(id: string, stored: StoredProviderConfig[]) {
    const existing = stored.find((p) => p.id === id);
    const defaultEndpoint = registry.get(id)?.meta.defaultEndpoint;
    config = existing ?? { id, endpoint: defaultEndpoint };
  }

  async function onProviderChange() {
    const state = await loadState();
    loadConfigFor(providerId, state.providers);
    await patchSettings({ defaultProviderId: providerId });
  }

  async function persistConfig() {
    config = { ...config, id: providerId };
    await upsertProvider(config);
    await patchSettings({ defaultProviderId: providerId });
  }

  async function onTargetChange() {
    await patchSettings(markTargetLangUserSet(targetLang));
  }

  async function doTranslate() {
    error = '';
    output = '';
    detected = undefined;
    if (!input.trim()) {
      error = '请输入要翻译的文本。';
      return;
    }
    await persistConfig();
    controller?.abort();
    controller = new AbortController();
    loading = true;
    try {
      const result = await translate({
        text: input,
        providerId,
        to: targetLang,
        from: 'auto',
        signal: controller.signal,
      });
      output = result.text;
      detected = result.detectedSourceLang;
    } catch (e) {
      error = e instanceof TranslateError || e instanceof Error ? e.message : String(e);
    } finally {
      loading = false;
    }
  }

  async function copyOut() {
    if (output) await navigator.clipboard.writeText(output);
  }
</script>

<main class="panel">
  <header class="panel__header">
    <h1 class="panel__title">Silent Translator</h1>
    <span class="panel__secure" title="所有请求直连你配置的服务商，密钥仅存本地">
      <span class="dot" aria-hidden="true"></span>
      直连 · 本地
    </span>
  </header>

  <section class="controls">
    <label class="field">
      <span class="field__label">服务商</span>
      <select bind:value={providerId} onchange={onProviderChange}>
        {#each providers as p (p.id)}
          <option value={p.id}>{p.displayName}</option>
        {/each}
      </select>
    </label>

    {#if meta}
      {#each meta.configSchema as f (f.key)}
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
              onblur={persistConfig}
            />
          {/if}
          {#if f.helper}<span class="field__helper">{f.helper}</span>{/if}
        </label>
      {/each}
    {/if}

    <label class="field">
      <span class="field__label">目标语言</span>
      <select bind:value={targetLang} onchange={onTargetChange}>
        {#each TARGET_LANGS as l (l.code)}
          <option value={l.code}>{l.label}</option>
        {/each}
      </select>
    </label>
  </section>

  <textarea
    class="io"
    bind:value={input}
    placeholder="输入或粘贴要翻译的文本…"
    rows="5"
  ></textarea>

  <button class="cta" onclick={doTranslate} disabled={loading}>
    {loading ? '翻译中…' : '翻译'}
  </button>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}

  {#if output}
    <section class="result">
      {#if detected}
        <p class="result__meta">检测到源语言：{detected}</p>
      {/if}
      <div class="result__text">{output}</div>
      <button class="ghost" onclick={copyOut}>复制</button>
    </section>
  {/if}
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
  .panel__secure {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--fs-xs);
    color: var(--color-secure);
  }
  .panel__secure .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-secure);
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }
  .field__label {
    font-size: var(--fs-sm);
    font-weight: var(--fw-medium);
    color: var(--color-muted-fg);
  }
  .field__helper {
    font-size: var(--fs-xs);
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
    min-height: 96px;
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
</style>
