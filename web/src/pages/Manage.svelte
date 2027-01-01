<script lang="ts">
  // The room's admin view for the user who created it; the site admin has /admin.
  import { onMount } from 'svelte'
  import AdminRoom from '../components/AdminRoom.svelte'
  import { api, ensureSession } from '../lib/api'
  import { t } from '../lib/i18n'
  import { router } from '../lib/router.svelte'

  let { roomId }: { roomId: string } = $props()
  let allowed = $state(false)

  // The room page also explains a missing room, a kick or a network error.
  function back() {
    if (router.route.name === 'manage') router.navigate(`/r/${roomId}`)
  }

  onMount(async () => {
    try {
      await ensureSession()
      allowed = (await api<{ admin: boolean }>('GET', `/api/rooms/${roomId}`)).admin
    } catch {
      /* not allowed */
    }
    if (!allowed) back()
  })
</script>

<main>
  {#if allowed}
    <AdminRoom {roomId} byOwner onclose={back} />
  {:else}
    <p class="muted">{t('common.loading')}</p>
  {/if}
</main>

<style>
  main {
    max-width: 900px;
    margin: 0 auto;
    padding: 8px var(--gutter) 16px;
  }
</style>
