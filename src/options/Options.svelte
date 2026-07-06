<script lang="ts">
  // Options root (docs/PLAN.md §5.4). M1: shell only.
  // Provider management / API key entry / default language land in M6.
</script>

<main class="options">
  <header class="options__header">
    <h1>Silent Translator · 设置</h1>
    <p class="muted">隐私优先 · 无第三方中转 · 无遥测</p>
  </header>

  <section class="card">
    <h2>服务商管理</h2>
    <p class="muted">M6：预设与自定义服务商、API Key 录入、默认语言设置将在此实现。</p>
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
    margin: 0 0 var(--space-2);
    font-size: var(--fs-lg);
    font-weight: var(--fw-medium);
  }

  .muted {
    margin: 0;
    color: var(--color-muted-fg);
    font-size: var(--fs-sm);
  }
</style>
