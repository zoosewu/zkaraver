<script lang="ts">
  // New-version banner floating at the bottom right of the admin page, over the content
  // without moving it (zoo-release docs/UI.md section 1).
  // Docker installs don't update themselves: "Update" shows the command to run.
  import { t } from '../lib/i18n'
  import { dismissUpdate, skipUpdate, update, UPDATE_COMMAND } from '../lib/update.svelte'

  let showCommand = $state(false)
  const s = $derived(update.status)
</script>

{#if s?.banner && s.latest && update.dismissed !== s.latest}
  <section class="banner" aria-live="polite">
    <div class="row">
      <strong class="what">{t('update.available', { version: `v${s.latest}` })}</strong>
      <span class="actions">
        <a class="link-button" href={s.releaseUrl} target="_blank" rel="noopener">{t('update.notes')}</a>
        <button class="small ghost" onclick={skipUpdate}>{t('update.skip')}</button>
        <button class="small primary" onclick={() => (showCommand = !showCommand)} aria-expanded={showCommand}>
          {t('update.install')}
        </button>
        <button class="small ghost close" onclick={dismissUpdate} aria-label={t('update.later')} title={t('update.later')}>✕</button>
      </span>
    </div>
    {#if showCommand}
      <div class="command">
        <span class="muted">{t('update.docker.command')}</span>
        <code>{UPDATE_COMMAND}</code>
      </div>
    {/if}
  </section>
{/if}

<style>
  /* Floats over the content; it takes no space and moves nothing. */
  .banner {
    position: fixed;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom));
    z-index: 70;
    max-width: calc(100vw - 32px);
    display: grid;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--accent);
    border-radius: 12px;
    background: linear-gradient(var(--accent-soft), var(--accent-soft)), var(--surface);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  }
  .row {
    flex-wrap: wrap;
    gap: 6px;
  }
  /* "Release notes" opens the browser, so it is a link, drawn like the ghost buttons. */
  .link-button {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    padding: 4px 10px;
    border-radius: 10px;
    font-size: 0.875rem;
    color: inherit;
    text-decoration: none;
  }
  .link-button:hover {
    background: var(--surface-2);
  }
  .what {
    margin-right: 8px;
  }
  /* The buttons stay together; on a narrow screen they move under the text. */
  .actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .command {
    display: grid;
    gap: 4px;
    font-size: 0.9rem;
  }
  code {
    user-select: all;
    overflow-wrap: anywhere;
  }
</style>
