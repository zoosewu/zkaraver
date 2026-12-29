<script lang="ts">
  // "About" for the admin page (zoo-release docs/UI.md section 2): version, update
  // status, links, and the author's other projects from the apex-code API. The list
  // shows the cached copy at once, however old, and refreshes it in the background
  // after a day (apex-code docs/API.md "快取：先顯示上次的資料").
  import { onMount } from 'svelte'
  import { locale, t } from '../lib/i18n'
  import { checkUpdate, formatTime, REPO, setAutoCheck, update, UPDATE_COMMAND } from '../lib/update.svelte'

  interface Project {
    name: string
    tagline: string
    platforms: string
    url: string
    cover: string | null
  }

  const PROJECTS_API = 'https://zoosewu.github.io/apex-code/api/v1/projects.json'
  const SELF = 'zkaraver'
  const ALL_PROJECTS = 'https://zoosewu.github.io/apex-code/'
  // Names from apex-code docs/API.md; values it doesn't list are skipped.
  const PLATFORMS: Record<string, string | Record<string, string>> = {
    windows: 'Windows',
    macos: 'macOS',
    linux: 'Linux',
    browser: { 'zh-TW': '瀏覽器', en: 'Browser' },
    vscode: 'VS Code',
    docker: 'Docker',
  }
  const CACHE_KEY = 'zkaraver.otherProjects'
  const DAY = 86_400_000

  const s = $derived(update.status)
  const checking = $derived(update.checking || !!s?.checking)
  let showCommand = $state(false)
  let projects = $state<Project[]>([])

  type Localized = string | Record<string, string> | undefined
  const pick = (v: Localized) =>
    typeof v === 'string' ? v : (v?.[locale === 'zh-TW' ? 'zh-TW' : 'en'] ?? v?.en ?? '')

  // The API's raw JSON is cached; only a response with a project list replaces it.
  const isList = (raw: unknown): raw is { projects: unknown[] } =>
    Array.isArray((raw as { projects?: unknown } | null)?.projects)

  function readCache(): { at: number; raw: { projects: unknown[] } } | null {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
      return typeof cached?.at === 'number' && isList(cached.raw) ? cached : null
    } catch {
      return null
    }
  }

  // Unknown fields are ignored.
  function toProjects(raw: { projects: unknown[] }): Project[] {
    return (raw.projects as any[])
      .filter((p) => p && typeof p.id === 'string' && p.id !== SELF && typeof p.links?.repo === 'string')
      .map((p) => ({
        name: String(p.name ?? p.id),
        tagline: pick(p.tagline),
        platforms: (Array.isArray(p.platforms) ? p.platforms : [])
          .filter((id: unknown) => typeof id === 'string' && PLATFORMS[id])
          .map((id: string) => pick(PLATFORMS[id]))
          .join(' · '),
        url: p.links.repo,
        cover: pick(p.thumbnail?.src) || null, // 320×200; the full screenshots are not downloaded
      }))
  }

  onMount(async () => {
    const cached = readCache()
    if (cached) projects = toProjects(cached.raw)
    if (cached && Date.now() - cached.at < DAY) return
    try {
      const res = await fetch(PROJECTS_API)
      if (!res.ok) return
      const raw = await res.json()
      if (!isList(raw)) return // malformed: keep the cached list
      projects = toProjects(raw)
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), raw }))
      } catch {
        /* no cache */
      }
    } catch {
      /* offline or unreadable: keep the cached list, or show nothing */
    }
  })
</script>

<!-- Order and buttons follow zoo-release docs/ui-layout.svg: A name, version and
     "check for updates"; B status; C links; D other projects. -->
<section class="card about">
  <h3>{t('about.title')}</h3>
  <div class="row">
    <strong>{t('app.name')}</strong>
    <span class="muted version">{s ? (s.devBuild ? s.current : `v${s.current}`) : ''}</span>
    <span class="spacer"></span>
    <button class="small" onclick={checkUpdate} disabled={checking || !s}>{t('update.check')}</button>
  </div>
  <div class="muted small">{t('about.tagline')}</div>

  {#if s}
    <div class="status small" aria-live="polite">
      {#if checking}
        {t('update.checking')}
      {:else if s.failed}
        {t('update.checkFailed')}
        <button class="small ghost" onclick={checkUpdate}>{t('update.retry')}</button>
      {:else if s.available && s.latest}
        {t('update.available', { version: `v${s.latest}` })}
        <a href={s.releaseUrl} target="_blank" rel="noopener">{t('update.notes')}</a>
        <button class="small primary" onclick={() => (showCommand = !showCommand)} aria-expanded={showCommand}>
          {t('update.install')}
        </button>
      {:else if s.devBuild && s.latest}
        {t('update.devBuild', { version: `v${s.latest}` })}
      {:else if s.lastCheck}
        {t('update.latest')}（{t('update.lastChecked', { time: formatTime(s.lastCheck) })}）
      {/if}
    </div>
    {#if showCommand && s.available}
      <div class="command small">
        <span class="muted">{t('update.docker.command')}</span>
        <code>{UPDATE_COMMAND}</code>
      </div>
    {/if}
    <label class="auto small">
      <input type="checkbox" checked={s.autoCheck} onchange={(e) => setAutoCheck(e.currentTarget.checked)} />
      {t('update.auto')}
    </label>
  {/if}

  <div class="links small">
    <a href={`${REPO}/releases`} target="_blank" rel="noopener">{t('update.notes')}</a> ·
    <a href={REPO} target="_blank" rel="noopener">{t('about.source')}</a> ·
    <a href={`${REPO}/issues`} target="_blank" rel="noopener">{t('about.issues')}</a> ·
    <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noopener">{t('about.license', { license: 'AGPL-3.0' })}</a>
  </div>

  {#if projects.length}
    <div class="others">
      <div class="row">
        <h4>{t('about.otherProjects')}</h4>
        <span class="spacer"></span>
        <a class="small" href={ALL_PROJECTS} target="_blank" rel="noopener">{t('about.allProjects')} →</a>
      </div>
      <ul>
        {#each projects as p (p.url)}
          <li>
            <a href={p.url} target="_blank" rel="noopener">
              {#if p.cover}<img src={p.cover} alt="" width="64" height="40" loading="lazy" />{:else}<span class="nocover"></span>{/if}
              <span class="text">
                <strong>{p.name}</strong>
                <span class="muted small">{p.tagline}</span>
                {#if p.platforms}<span class="muted small">{p.platforms}</span>{/if}
              </span>
            </a>
          </li>
        {/each}
      </ul>
    </div>
  {/if}
</section>

<style>
  .about {
    display: grid;
    gap: 8px;
  }
  .spacer {
    flex: 1;
  }
  .small {
    font-size: 0.85rem;
  }
  .version {
    margin-left: 6px;
  }
  .status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-height: 1.6em;
  }
  .command {
    display: grid;
    gap: 4px;
  }
  code {
    user-select: all;
    overflow-wrap: anywhere;
  }
  .auto {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .auto input {
    width: 18px;
    height: 18px;
    min-height: 0;
    padding: 0;
    margin: 0;
    accent-color: var(--accent);
  }
  .others {
    display: grid;
    gap: 6px;
    border-top: 1px solid var(--border);
    padding-top: 8px;
  }
  .others h4 {
    margin: 0;
    font-size: 0.95rem;
  }
  .others ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px 16px;
  }
  .others li a {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    color: inherit;
    text-decoration: none;
  }
  .others img,
  .nocover {
    flex: none;
    width: 64px;
    height: 40px;
    border-radius: 6px;
    object-fit: cover;
    object-position: left top;
    background: var(--accent-soft);
  }
  /* The tagline wraps in full; it is never cut off with "…". */
  .text {
    display: grid;
    min-width: 0;
    overflow-wrap: anywhere;
  }
</style>
