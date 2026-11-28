// Update check state for the admin page (zoo-release docs/UPDATE.md, docs/UI.md).
// The server checks GitHub; this only reads and changes its status.
import { api } from './api'
import { t } from './i18n'

export interface UpdateStatus {
  current: string
  latest?: string
  available: boolean
  banner: boolean
  devBuild: boolean
  lastCheck?: number
  autoCheck: boolean
  skipped?: string
  checking: boolean
  failed: boolean
  releaseUrl: string
}

export const REPO = 'https://github.com/zoosewu/zkaraver'
export const UPDATE_COMMAND = 'docker compose pull && docker compose up -d'

// "Later" hides the banner until the admin page is opened again.
const DISMISSED_KEY = 'zkaraver.updateDismissed'
function readDismissed(): string | null {
  try {
    return sessionStorage.getItem(DISMISSED_KEY)
  } catch {
    return null
  }
}

export const update = $state<{ status: UpdateStatus | null; dismissed: string | null; checking: boolean }>({
  status: null,
  dismissed: readDismissed(),
  checking: false,
})

export async function loadUpdate() {
  try {
    update.status = await api<UpdateStatus>('GET', '/api/admin/update')
  } catch {
    /* keep the last status */
  }
}

export async function checkUpdate() {
  update.checking = true
  try {
    update.status = await api<UpdateStatus>('POST', '/api/admin/update/check')
  } catch {
    if (update.status) update.status = { ...update.status, failed: true }
  } finally {
    update.checking = false
  }
}

export async function setAutoCheck(autoCheck: boolean) {
  update.status = await api<UpdateStatus>('PUT', '/api/admin/update', { autoCheck })
}

export async function skipUpdate() {
  update.status = await api<UpdateStatus>('PUT', '/api/admin/update', { skip: true })
}

export function dismissUpdate() {
  update.dismissed = update.status?.latest ?? ''
  try {
    sessionStorage.setItem(DISMISSED_KEY, update.dismissed)
  } catch {
    /* this page view only */
  }
}

/** "今天 14:31", "昨天 09:05", or "11/26 14:31". */
export function formatTime(ms: number): string {
  const d = new Date(ms)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diff = Math.round((day(new Date()) - day(d)) / 86_400_000)
  if (diff === 0) return `${t('common.today')} ${hm}`
  if (diff === 1) return `${t('common.yesterday')} ${hm}`
  return `${d.getMonth() + 1}/${d.getDate()} ${hm}`
}
