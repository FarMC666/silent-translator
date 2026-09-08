<script lang="ts">
  // Options settings page (docs/PLAN.md §5.4 / §10). Grounded in ui-ux-pro-max §8.
  import { onMount } from 'svelte';
  import { getRegistry, syncCustomProviders, registerCustomProvider } from '@/providers';
  import {
    loadState,
    upsertProvider,
    patchSettings,
    addCustomProvider,
    removeCustomProvider,
  } from '@/core/storage';
  import { markTargetLangUserSet } from '@/core/language';
  import { applyTheme, watchSystemTheme } from '@/core/theme';
  import { ensureHostPermission, originFromEndpoint } from '@/core/permissions';
  import { TARGET_LANGS, SOURCE_LANGS, AUTO_DETECT_KEY } from '@/core/langs';
  import type { ProviderMeta } from '@/providers/types';
  import type {
    StoredProviderConfig,
    CustomProviderSpec,
    SourceLang,
    ThemePref,
  } from '@/shared/types';

  const t = (name: string, substitutions?: string | string[]): string =>
    chrome.i18n.getMessage(name, substitutions) || name;

  const registry = getRegistry();

  let providers = $state<ProviderMeta[]>([]);
  let configs = $state<Record<string, StoredProviderConfig>>({});
  let defaultProviderId = $state<string | null>(null);
  let targetLang = $state('en');
  let sourceLang = $state<SourceLang>('auto');
  let theme = $state<ThemePref>('system');
  let grantedHosts = $state<string[]>([]);
  let reveal = $state<Record<string, boolean>>({});
  let saved = $state<string | null>(null);

  let newName = $state('');
  let newEndpoint = $state('');
  let newModel = $state('');
  let addError = $state('');
  let providerError = $state<Record<string, string>>({});

  onMount(async () => {
    document.title = t('optionsTitle');
    await syncCustomProviders();
    await refresh();
  });

  // Live-update when the OS scheme changes while preference is 'system'.
  onMount(() => watchSystemTheme(() => theme));

  async function refresh() {
    const state = await loadState();
    providers = registry.list();
    const map: Record<string, StoredProviderConfig> = {};
    for (const m of providers) {
      map[m.id] = state.providers.find((p) => p.id === m.id) ?? {
        id: m.id,
        endpoint: m.defaultEndpoint,
      };
    }
    configs = map;
    defaultProviderId = state.settings.defaultProviderId;
    targetLang = state.settings.targetLang ?? targetLang;
    sourceLang = state.settings.sourceLang;
    theme = state.settings.theme;
    applyTheme(theme);
    grantedHosts = state.grantedHosts;
  }

  async function setTheme(pref: ThemePref) {
    theme = pref;
    applyTheme(pref);
    await patchSettings({ theme: pref });
  }

  function flashSaved(id: string) {
    saved = id;
    setTimeout(() => (saved = null), 1500);
  }

  async function saveProvider(id: string) {
    const cfg = configs[id];
    if (!cfg) return;
    providerError = { ...providerError, [id]: '' };

    // Request host permission in user gesture context.
    if (cfg.apiKey) {
      const provider = registry.get(id);
      const endpoint = cfg.endpoint || provider?.meta.defaultEndpoint;
      if (endpoint) {
        try {
          const hasPerm = await ensureHostPermission(endpoint);
          if (!hasPerm) {
            providerError = { ...providerError, [id]: t('errorHostNotGranted') };
            return;
          }
        } catch {
          providerError = { ...providerError, [id]: t('errorInvalidUrl') };
          return;
        }
      }
    }

    // Save first so the SW can read the config for the test.
    await upsertProvider({ ...cfg, id });

    // Test translation after saving.
    if (cfg.apiKey) {
      try {
        await new Promise<void>((resolve, reject) => {
          chrome.runtime.sendMessage({
            type: 'TEST_TRANSLATE',
            providerId: id,
            text: 'Hello',
            from: 'auto',
            to: 'en',
          }, (response) => {
            if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
            else if (response?.error) reject(new Error(response.error));
            else resolve();
          });
        });
      } catch (e) {
        providerError = { ...providerError, [id]: t('errorTranslateFailed') + ': ' + (e instanceof Error ? e.message : String(e)) };
        return;
      }
    }

    flashSaved(id);
  }

  async function setDefault(id: string) {
    defaultProviderId = id;
    await patchSettings({ defaultProviderId: id });
  }

  async function onTargetChange() {
    await patchSettings(markTargetLangUserSet(targetLang));
  }
  async function onSourceChange() {
    await patchSettings({ sourceLang });
  }

  async function addCustom() {
    addError = '';
    if (!newName.trim() || !newEndpoint.trim()) {
      addError = t('errorNameAndEndpoint');
      return;
    }
    try {
      originFromEndpoint(newEndpoint);
    } catch {
      addError = t('errorInvalidUrl');
      return;
    }
    const spec: CustomProviderSpec = {
      id: `custom-${crypto.randomUUID()}`,
      displayName: newName.trim(),
      endpoint: newEndpoint.trim(),
      defaultModel: newModel.trim() || 'gpt-4o-mini',
    };
    await addCustomProvider(spec);
    registerCustomProvider(spec);
    newName = newEndpoint = newModel = '';
    await refresh();
  }

  async function deleteCustom(id: string, name: string) {
    if (!confirm(t('confirmDeleteProvider', [name]))) return;
    await removeCustomProvider(id);
    registry.unregister(id);
    await refresh();
  }

  function isCustom(id: string): boolean {
    return id.startsWith('custom-');
  }
</script>

<main class="options">
  <header class="options__header">
    <h1>{t('optionsTitle')}</h1>
  </header>

  <section class="card">
    <h2>{t('theme')}</h2>
    <div class="seg" role="group" aria-label={t('uiTheme')}>
      <button class="seg__btn" class:seg__btn--on={theme === 'system'} onclick={() => setTheme('system')}>
        {t('followSystem')}
      </button>
      <button class="seg__btn" class:seg__btn--on={theme === 'light'} onclick={() => setTheme('light')}>
        {t('light')}
      </button>
      <button class="seg__btn" class:seg__btn--on={theme === 'dark'} onclick={() => setTheme('dark')}>
        {t('dark')}
      </button>
    </div>
  </section>

  <section class="card">
    <h2>{t('defaultLang')}</h2>
    <div class="row">
      <label class="field">
        <span class="field__label">{t('sourceLang')}</span>
        <select bind:value={sourceLang} onchange={onSourceChange}>
          {#each SOURCE_LANGS as l (l.code)}<option value={l.code}>{l.code === 'auto' ? t(AUTO_DETECT_KEY) : l.label}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span class="field__label">{t('targetLang')}</span>
        <select bind:value={targetLang} onchange={onTargetChange}>
          {#each TARGET_LANGS as l (l.code)}<option value={l.code}>{l.label}</option>{/each}
        </select>
      </label>
    </div>
    <p class="field__helper">{t('targetLangHelper')}</p>
  </section>

  <section class="card">
    <h2>{t('providers')}</h2>
    <p class="muted">{t('providersDescription')}</p>

    {#each providers as p (p.id)}
      <details class="provider">
        <summary>
          <span class="provider__name">{p.displayName}</span>
          <span class="provider__kind">{p.kind === 'ai' ? t('aiProvider') : t('classicProvider')}</span>
          {#if defaultProviderId === p.id}<span class="badge">{t('defaultBadge')}</span>{/if}
        </summary>

        <div class="provider__body">
          {#each p.configSchema as f (f.key)}
            <label class="field">
              <span class="field__label">{f.label}{f.required ? ' *' : ''}</span>
              {#if f.type === 'select'}
                <select
                  value={(configs[p.id] as unknown as Record<string, string>)[f.key] ??
                    f.options?.[0]?.value ??
                    ''}
                  onchange={(e) =>
                    (configs[p.id] = {
                      ...configs[p.id],
                      [f.key]: (e.currentTarget as HTMLSelectElement).value,
                    })}
                >
                  {#each f.options ?? [] as opt (opt.value)}<option value={opt.value}
                      >{opt.label}</option
                    >{/each}
                </select>
              {:else if f.type === 'textarea'}
                <textarea
                  rows="4"
                  placeholder={f.placeholder ?? ''}
                  value={(configs[p.id] as unknown as Record<string, string>)[f.key] ?? ''}
                  oninput={(e) =>
                    (configs[p.id] = {
                      ...configs[p.id],
                      [f.key]: (e.currentTarget as HTMLTextAreaElement).value,
                    })}
                ></textarea>
              {:else if f.type === 'password'}
                <span class="pw">
                  <input
                    type={reveal[p.id + f.key] ? 'text' : 'password'}
                    placeholder={f.placeholder ?? ''}
                    value={(configs[p.id] as unknown as Record<string, string>)[f.key] ?? ''}
                    oninput={(e) =>
                      (configs[p.id] = {
                        ...configs[p.id],
                        [f.key]: (e.currentTarget as HTMLInputElement).value,
                      })}
                  />
                  <button
                    type="button"
                    class="pw__toggle"
                    aria-label={reveal[p.id + f.key] ? t('hide') : t('show')}
                    onclick={() => (reveal = { ...reveal, [p.id + f.key]: !reveal[p.id + f.key] })}
                    >{reveal[p.id + f.key] ? t('hide') : t('show')}</button
                  >
                </span>
              {:else}
                <input
                  type="text"
                  placeholder={f.placeholder ?? ''}
                  value={(configs[p.id] as unknown as Record<string, string>)[f.key] ?? ''}
                  oninput={(e) =>
                    (configs[p.id] = {
                      ...configs[p.id],
                      [f.key]: (e.currentTarget as HTMLInputElement).value,
                    })}
                />
              {/if}
              {#if f.helper}<span class="field__helper">{t(f.helper)}</span>{/if}
            </label>
          {/each}

          <div class="provider__actions">
            <button class="btn btn--primary" onclick={() => saveProvider(p.id)}>
              {saved === p.id ? t('saved') : t('testBeforeSave')}
            </button>
            <button
              class="btn"
              disabled={defaultProviderId === p.id}
              onclick={() => setDefault(p.id)}
            >
              {t('setDefault')}
            </button>
            {#if isCustom(p.id)}
              <button class="btn btn--danger" onclick={() => deleteCustom(p.id, p.displayName)}>
                {t('delete')}
              </button>
            {/if}
          </div>
          {#if providerError[p.id]}
            <p class="error" role="alert">{providerError[p.id]}</p>
          {/if}
        </div>
      </details>
    {/each}
  </section>

  <section class="card">
    <h2>{t('addCustomProvider')}</h2>
    <p class="muted">{t('customProviderDesc')}</p>
    <div class="row">
      <label class="field">
        <span class="field__label">{t('nameRequired')}</span>
        <input bind:value={newName} placeholder="My LLM" />
      </label>
      <label class="field">
        <span class="field__label">{t('defaultModel')}</span>
        <input bind:value={newModel} placeholder="gpt-4o-mini" />
      </label>
    </div>
    <label class="field">
      <span class="field__label">{t('endpointRequired')}</span>
      <input bind:value={newEndpoint} placeholder="https://host/v1/chat/completions" />
    </label>
    {#if addError}<p class="error" role="alert">{addError}</p>{/if}
    <button class="btn btn--primary" onclick={addCustom}>{t('add')}</button>
  </section>

  <section class="card">
    <h2>{t('grantedHosts')}</h2>
    {#if grantedHosts.length}
      <ul class="hosts">
        {#each grantedHosts as h (h)}<li>{h}</li>{/each}
      </ul>
    {:else}
      <p class="muted">{t('noGrantedHosts')}</p>
    {/if}
  </section>
</main>

<style>
  .options {
    max-width: 720px;
    margin: 0 auto;
    padding: var(--space-6) var(--space-5);
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }
  .options__header h1 {
    margin: 0 0 var(--space-2);
    font-size: var(--fs-xl);
    font-weight: var(--fw-bold);
  }
  .card {
    padding: var(--space-5);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }
  .card h2 {
    margin: 0 0 var(--space-3);
    font-size: var(--fs-lg);
    font-weight: var(--fw-medium);
  }
  .muted {
    margin: 0 0 var(--space-3);
    color: var(--color-muted-fg);
    font-size: var(--fs-sm);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }
  .seg {
    display: inline-flex;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .seg__btn {
    padding: var(--space-2) var(--space-4);
    font: inherit;
    font-size: var(--fs-sm);
    color: var(--color-fg);
    background: var(--color-bg);
    border: none;
    border-right: 1px solid var(--color-border);
    cursor: pointer;
    transition: background var(--dur-fast) var(--ease-out);
  }
  .seg__btn:last-child {
    border-right: none;
  }
  .seg__btn--on {
    color: var(--color-on-primary);
    background: var(--color-primary);
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-bottom: var(--space-3);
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
  textarea {
    width: 100%;
    padding: var(--space-2) var(--space-3);
    font: inherit;
    color: var(--color-fg);
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    box-sizing: border-box;
  }
  textarea {
    resize: vertical;
  }
  .pw {
    display: flex;
    gap: var(--space-2);
  }
  .pw__toggle {
    flex: 0 0 auto;
    padding: 0 var(--space-3);
    font: inherit;
    font-size: var(--fs-sm);
    color: var(--color-primary);
    background: transparent;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .provider {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    margin-bottom: var(--space-2);
    padding: var(--space-3);
  }
  .provider summary {
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .provider__name {
    font-weight: var(--fw-medium);
  }
  .provider__kind {
    font-size: var(--fs-xs);
    color: var(--color-muted-fg);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    padding: 0 var(--space-2);
  }
  .badge {
    font-size: var(--fs-xs);
    color: var(--color-on-primary);
    background: var(--color-primary);
    border-radius: 999px;
    padding: 0 var(--space-2);
  }
  .provider__body {
    margin-top: var(--space-3);
  }
  .provider__actions {
    display: flex;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .btn {
    padding: var(--space-2) var(--space-4);
    font: inherit;
    font-size: var(--fs-sm);
    color: var(--color-fg);
    background: var(--color-bg);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .btn--primary {
    color: var(--color-on-primary);
    background: var(--color-primary);
    border-color: transparent;
  }
  .btn--danger {
    margin-left: auto;
    color: var(--color-on-danger);
    background: var(--color-danger);
    border-color: transparent;
  }
  .error {
    margin: 0 0 var(--space-2);
    padding: var(--space-2) var(--space-3);
    font-size: var(--fs-sm);
    color: var(--color-on-danger);
    background: var(--color-danger);
    border-radius: var(--radius-sm);
  }
  .hosts {
    margin: 0;
    padding-left: var(--space-4);
    font-size: var(--fs-sm);
    color: var(--color-muted-fg);
  }
</style>
