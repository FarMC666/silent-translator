<script lang="ts">
  // Side panel root (docs/PLAN.md §5.3). M1: minimal shell + secure-status line.
  // Full language selector / swap / result card land in M4.
  const version = '0.1.0';
</script>

<main class="panel">
  <header class="panel__header">
    <h1 class="panel__title">Silent Translator</h1>
    <span class="panel__secure" title="所有请求直连你配置的服务商，密钥仅存本地">
      <span class="dot" aria-hidden="true"></span>
      直连 · 本地
    </span>
  </header>

  <section class="panel__placeholder">
    <p>侧边栏界面将在 M4 落地：语言选择、自动识别、互换按钮、结果卡。</p>
    <p class="muted">v{version} · M1 基础架构</p>
  </section>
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

  .panel__placeholder {
    padding: var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .panel__placeholder p {
    margin: 0 0 var(--space-2);
  }

  .muted {
    color: var(--color-muted-fg);
    font-size: var(--fs-sm);
  }
</style>
