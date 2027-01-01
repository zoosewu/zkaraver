<script lang="ts">
  import { onMount } from 'svelte'
  import { api, ensureSession, errorCode } from '../lib/api'
  import { errorText, t } from '../lib/i18n'
  import { router } from '../lib/router.svelte'
  import { toast } from '../lib/toast.svelte'
  import type { AppConfig } from '../lib/types'

  let code = $state('')
  let canCreate = $state(false)
  let creating = $state(false)

  onMount(async () => {
    try {
      canCreate = (await api<AppConfig>('GET', '/api/config')).allowUserRooms
    } catch {
      /* entering an existing room still works */
    }
  })

  function go(e: SubmitEvent) {
    e.preventDefault()
    const id = code.trim()
    if (id) router.navigate(`/r/${encodeURIComponent(id)}`)
  }

  async function create() {
    creating = true
    try {
      await ensureSession()
      const r = await api<{ id: string }>('POST', '/api/rooms', { name: code })
      router.navigate(`/r/${r.id}`)
    } catch (e) {
      const error = errorCode(e)
      if (error === 'room_creation_disabled') canCreate = false // turned off while this page was open
      toast(errorText(error), 'error')
    } finally {
      creating = false
    }
  }
</script>

<main class="center-screen">
  <div class="narrow">
    <img class="logo" src="/favicon.svg" alt="" width="88" height="88" />
    <h1>{t('home.title')}</h1>
    <form class="row" onsubmit={go}>
      <input bind:value={code} placeholder={t('home.enterCode')} autocapitalize="off" autocomplete="off" />
      <button class="primary" type="submit">{t('home.go')}</button>
      {#if canCreate}
        <button type="button" onclick={create} disabled={creating || !code.trim()}>{t('home.create')}</button>
      {/if}
    </form>
    <p class="muted">{t('home.scanHint')}</p>
    <p class="muted">{t('home.tvHint', { url: `${location.origin}/tv` })}</p>
    <a href="/admin" onclick={(e) => (e.preventDefault(), router.navigate('/admin'))}>{t('home.admin')}</a>
  </div>
</main>

<style>
  .logo {
    width: 88px;
    height: 88px;
    filter: drop-shadow(0 8px 20px rgb(0 0 0 / 0.3));
  }
</style>
