import { expect, test, type Page } from '@playwright/test'
import { adminCookie, BASE, createRoom, enqueue, newUser, roomState, skipCurrent, songId, uniqueRoom } from './helpers'

async function adminPage(browser: import('@playwright/test').Browser, mobile = false) {
  const cookie = await adminCookie()
  const ctx = await browser.newContext(mobile ? { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true } : {})
  const [name, value] = cookie.split('=')
  await ctx.addCookies([{ name, value, url: BASE }])
  return { page: await ctx.newPage(), cookie }
}

test('admin: room names follow the rules', async ({ browser }) => {
  const { page } = await adminPage(browser)
  await page.goto('/admin')
  const input = page.locator('form.create input')
  await input.fill('客廳')
  expect(await input.evaluate((el: HTMLInputElement) => el.checkValidity())).toBe(false)
  const name = uniqueRoom('Admin')
  await input.fill(name)
  await page.locator('form.create button').click()
  await expect(page.locator('.admin-room .name')).toContainText(name)
})

test('admin decides whether users can create rooms', async ({ browser }) => {
  const { page, cookie } = await adminPage(browser)
  const allowed = async () => (await (await fetch(`${BASE}/api/config`)).json()).allowUserRooms
  const guest = await (await browser.newContext({ viewport: { width: 360, height: 720 } })).newPage()
  const create = guest.getByRole('button', { name: '建立' })
  try {
    // Off by default: the home page only enters rooms.
    await guest.goto('/')
    await expect(guest.getByRole('button', { name: '進入' })).toBeVisible()
    await expect(create).toHaveCount(0)

    await page.goto('/admin')
    const box = page.getByRole('checkbox', { name: '允許一般使用者建立房間' })
    await expect(box).not.toBeChecked()
    await box.check()
    await expect.poll(allowed).toBe(true)
    await page.reload()
    await expect(box).toBeChecked()

    // On: a guest creates a room and lands in it.
    await guest.reload()
    await expect(create).toBeDisabled()
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    const name = uniqueRoom('Guest')
    await guest.locator('form input').fill(name)
    await create.click()
    await expect(guest).toHaveURL(`${BASE}/r/${name}`)
    await expect(guest.getByText('你的暱稱')).toBeVisible()

    // The creator is the room's owner: controls a guest's song, including its speed.
    await guest.locator('form input').fill('Owner')
    await guest.getByRole('button', { name: '加入' }).click()
    const u = await newUser(name, 'Singer')
    await enqueue(name, u, await songId('倔強'))
    await expect(guest.locator('.now-text')).toContainText('倔強')
    const tv = await (await browser.newContext()).newPage()
    await tv.goto(`/r/${name}/player`)
    await expect.poll(async () => (await roomState(name, u)).player.online).toBe(true)
    await guest.setViewportSize({ width: 360, height: 600 }) // the longest sheet on a small phone
    await guest.locator('.transport .more').click()
    await guest.locator('.panel .action', { hasText: '加快' }).click()
    const speed = guest.locator('.panel .sub')
    await expect(speed).toContainText('速度 1.05×')
    await expect(speed).toBeInViewport({ ratio: 1 }) // stays visible while the list scrolls
    expect((await roomState(name, u)).player.rate).toBe(105)
    await guest.locator('.panel .cancel').click()

    // And manages it on its own page, without access to other rooms.
    await guest.getByRole('button', { name: '房間設定' }).click()
    await guest.locator('.panel .action', { hasText: '管理房間' }).click()
    await expect(guest).toHaveURL(`${BASE}/r/${name}/manage`)
    await expect(guest.locator('.admin-room .rate')).toHaveText('1.05×')
    await guest.locator('.admin-room .tabs button', { hasText: '成員' }).click()
    const members = guest.locator('.admin-room .body li')
    await expect(members.filter({ hasText: 'Owner' })).toContainText('房主')
    await expect(members.getByRole('button', { name: '踢出' })).toHaveCount(1) // not themselves
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    await guest.locator('.admin-room .back').click()
    await expect(guest).toHaveURL(`${BASE}/r/${name}`)

    // Someone else is sent back to the room page.
    const stranger = await (await browser.newContext()).newPage()
    await stranger.goto(`/r/${name}/manage`)
    await expect(stranger).toHaveURL(`${BASE}/r/${name}`)

    // Turned off while the home page is open: refused, and the button goes away.
    await guest.goto('/')
    await expect(create).toBeVisible()
    await box.uncheck()
    await expect.poll(allowed).toBe(false)
    await guest.locator('form input').fill(uniqueRoom('Guest'))
    await create.click()
    await expect(guest.getByText('管理員目前不開放建立房間')).toBeVisible()
    await expect(create).toHaveCount(0)
  } finally {
    await fetch(`${BASE}/api/admin/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ allowUserRooms: false }),
    })
  }
})

test('admin on a phone: fixed controls, tabs, history loads as you scroll', async ({ browser }) => {
  test.setTimeout(120_000)
  const { page, cookie } = await adminPage(browser, true)
  const room = await createRoom(cookie)
  const u = await newUser(room, 'U')
  const titles = ['倔強', '晴天', '遇見']
  for (let i = 0; i < 60; i++) {
    await enqueue(room, u, await songId(titles[i % 3]))
    await skipCurrent(room, cookie, u)
  }
  await enqueue(room, u, await songId('這是一首'))
  await enqueue(room, u, await songId('晴天'))

  await page.addInitScript((r) => localStorage.setItem('zkaraver.adminRoom', r), room)
  await page.goto('/admin')
  const top = page.locator('.admin-room .top')
  await expect(top.locator('.now-text')).toContainText('這是一首')
  await expect(top.locator('.transport button')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  // Tabs.
  await expect(page.locator('.admin-room .body li')).toHaveCount(1) // queue: one waiting song
  await top.locator('.tabs button', { hasText: '設定' }).click()
  await expect(page.locator('.admin-room .danger-zone')).toBeVisible()
  // The TV QR size is a room setting.
  const qrSize = page.locator('.admin-room label', { hasText: 'QR code 大小' }).locator('input')
  await expect(qrSize).toHaveValue('40')
  await qrSize.fill('30')
  await page.locator('.admin-room .settings button.primary').click()
  await expect
    .poll(async () => {
      const rooms = await (await fetch(`${BASE}/api/admin/rooms`, { headers: { Cookie: cookie } })).json()
      return rooms.find((r: { settings: { name: string } }) => r.settings.name === room)?.settings.qrSize
    })
    .toBe(30)
  await top.locator('.tabs button', { hasText: '成員' }).click()
  await expect(page.locator('.admin-room .body li')).toContainText('U')

  // History: 50 first, the rest when the end of the list scrolls into view.
  await top.locator('.tabs button', { hasText: '紀錄' }).click()
  const rows = page.locator('.admin-room .body li')
  await expect(rows).toHaveCount(50)
  await page.locator('.admin-room .end').scrollIntoViewIfNeeded()
  await expect(rows).toHaveCount(60)
  await expect(page.locator('.admin-room .end')).toHaveText('沒有更早的紀錄了')
  // The controls are still on screen after scrolling down.
  expect((await top.boundingBox())!.y).toBeGreaterThanOrEqual(0)
  expect((await top.boundingBox())!.y).toBeLessThan(5)
})

test('admin: seek and speed buttons drive the room', async ({ browser }) => {
  const { page, cookie } = await adminPage(browser)
  const room = await createRoom(cookie)
  const u = await newUser(room, 'U')
  await enqueue(room, u, await songId('晴天'))
  await page.addInitScript((r) => localStorage.setItem('zkaraver.adminRoom', r), room)
  await page.goto('/admin')
  const bar = page.locator('.admin-room .seekbar')
  await expect(bar.locator('.rate')).toHaveText('1.00×')
  await bar.locator('button', { hasText: '+' }).click()
  await bar.locator('button', { hasText: '+' }).click()
  await expect(bar.locator('.rate')).toHaveText('1.10×')
  await bar.locator('.rate').click()
  await expect(bar.locator('.rate')).toHaveText('1.00×')
  await bar.locator('button', { hasText: '3s ⏩' }).click()
  await expect.poll(async () => (await roomState(room, u)).player.seekNonce).toBe(1)
  expect((await roomState(room, u)).player.seekDelta).toBe(3)

  // Key change from the "⋯" sheet.
  await page.locator('.admin-room .transport .more').click()
  await page.locator('.panel .action', { hasText: '升 key' }).click()
  await expect(page.locator('.admin-room .now .badge', { hasText: 'Key +1' })).toBeVisible()
})

test('admin: about, update check, and the new-version banner', async ({ browser }) => {
  const { page, cookie } = await adminPage(browser)
  // The author's other projects (apex-code API, mocked): this project is left out,
  // unknown platforms are skipped, and the tagline is shown in full.
  const longTagline = '一句很長很長的介紹，'.repeat(8)
  await page.route('https://zoosewu.github.io/apex-code/api/v1/projects.json', (r) =>
    r.fulfill({
      json: {
        apiVersion: '1.0.0',
        projects: [
          { id: 'zkaraver', name: 'Z Karaver', tagline: { 'zh-TW': '自己' }, platforms: ['docker'], links: { repo: 'https://x/self' }, screenshots: [] },
          {
            id: 'a', name: 'Proj A', tagline: { 'zh-TW': longTagline, en: 'A' }, platforms: ['windows', 'macos', 'toaster', 'browser'],
            links: { repo: 'https://x/a' },
            thumbnail: { src: { 'zh-TW': 'https://x/a-thumb.jpg?v=1', en: 'https://x/a-thumb.jpg?v=1' }, width: 320, height: 200 },
            screenshots: [{ src: { 'zh-TW': 'https://x/a-full.png', en: 'https://x/a-full.png' } }],
          },
        ],
      },
    }),
  )
  await page.goto('/admin')
  const about = page.locator('section.about')
  await expect(about).toContainText('Z Karaver')
  const others = about.locator('.others')
  await expect(others.getByRole('link', { name: '查看全部' })).toHaveAttribute('href', 'https://zoosewu.github.io/apex-code/')
  await expect(others.locator('li')).toHaveCount(1)
  const card = others.locator('li').first()
  await expect(card.getByRole('link')).toHaveAttribute('href', 'https://x/a')
  await expect(card).toContainText('Windows · macOS · 瀏覽器')
  await expect(card).toContainText(longTagline)
  await expect(card.locator('img')).toHaveAttribute('src', 'https://x/a-thumb.jpg?v=1') // the thumbnail, not the screenshot
  await expect(about.getByRole('link', { name: '原始碼' })).toHaveAttribute('href', 'https://github.com/zoosewu/zkaraver')
  await expect(about.getByRole('link', { name: '授權 AGPL-3.0' })).toBeVisible()

  // A manual check reaches GitHub or fails; either way it ends with a status line.
  await about.getByRole('button', { name: '檢查更新' }).click()
  await expect(about.locator('.status')).toContainText(/無法檢查更新|開發版|已是最新版|有新版本/, { timeout: 20_000 })

  // Automatic checks can be turned off, and that is kept on the server.
  const auto = about.getByRole('checkbox', { name: '自動檢查更新' })
  await expect(auto).toBeChecked()
  await auto.uncheck()
  await expect
    .poll(async () => (await (await fetch(`${BASE}/api/admin/update`, { headers: { Cookie: cookie } })).json()).autoCheck)
    .toBe(false)
  await auto.check()
  await expect
    .poll(async () => (await (await fetch(`${BASE}/api/admin/update`, { headers: { Cookie: cookie } })).json()).autoCheck)
    .toBe(true)

  // The banner, with a minor release available (status mocked).
  const status = {
    current: '0.1.0', latest: '0.2.0', available: true, banner: true, devBuild: false, autoCheck: true,
    checking: false, failed: false, releaseUrl: 'https://github.com/zoosewu/zkaraver/releases/tag/v0.2.0',
  }
  const sidebarY = () => page.evaluate(() => (scrollTo(0, 0), document.querySelector('.sidebar')!.getBoundingClientRect().y))
  const before = await sidebarY()
  await page.route('**/api/admin/update', (r) => r.fulfill({ json: status }))
  await page.reload()
  const banner = page.locator('section.banner')
  await expect(banner).toContainText('有新版本 v0.2.0')
  // It floats at the bottom right over the content and moves nothing.
  expect(await sidebarY()).toBe(before)
  const box = (await banner.boundingBox())!
  const vp = page.viewportSize()!
  expect(Math.round(vp.width - box.x - box.width)).toBe(16)
  expect(Math.round(vp.height - box.y - box.height)).toBe(16)
  await expect(banner.getByRole('link', { name: '版本說明' })).toHaveAttribute('href', status.releaseUrl)
  await banner.getByRole('button', { name: '更新' }).click()
  await expect(banner).toContainText('docker compose pull && docker compose up -d')
  await banner.getByRole('button', { name: '稍後' }).click()
  await expect(banner).toHaveCount(0)
  await page.reload()
  await expect(page.locator('section.about')).toContainText('有新版本 v0.2.0') // About still says so
  await expect(banner).toHaveCount(0) // "later" lasts for this browser tab
})

test('admin: other projects show the cached list first and survive failures', async ({ browser }) => {
  const API = 'https://zoosewu.github.io/apex-code/api/v1/projects.json'
  const KEY = 'zkaraver.otherProjects'
  const project = (name: string) => ({ id: name, name, tagline: { 'zh-TW': name, en: name }, platforms: [], links: { repo: `https://x/${name}` } })
  const stale = JSON.stringify({ at: Date.now() - 3 * 86_400_000, raw: { projects: [project('Cached One')] } })
  const cards = (page: Page) => page.locator('section.about .others li')

  // No cache and offline: the section is not shown.
  {
    const { page } = await adminPage(browser)
    let asked = false
    await page.route(API, (r) => ((asked = true), r.abort()))
    await page.goto('/admin')
    await expect(page.locator('section.about')).toBeVisible()
    await expect.poll(() => asked).toBe(true)
    await expect(page.locator('section.about .others')).toHaveCount(0)
  }

  // An old cache while offline: shown as is.
  {
    const { page } = await adminPage(browser)
    await page.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, stale])
    await page.route(API, (r) => r.abort())
    await page.goto('/admin')
    await expect(cards(page)).toHaveCount(1)
    await expect(cards(page)).toContainText('Cached One')
  }

  // A malformed answer keeps the cached list and does not overwrite the cache;
  // a good one replaces both.
  {
    const { page } = await adminPage(browser)
    await page.addInitScript(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v), [KEY, stale])
    let answer: unknown = { apiVersion: '9', items: [] }
    await page.route(API, (r) => r.fulfill({ json: answer }))
    await page.goto('/admin')
    await expect(cards(page)).toContainText('Cached One')
    await page.waitForTimeout(500)
    await expect(cards(page)).toContainText('Cached One')
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBe(stale)

    answer = { apiVersion: '1.1.0', projects: [project('Fresh One'), project('Fresh Two')] }
    await page.reload()
    await expect(cards(page)).toHaveCount(2)
    await expect(cards(page).first()).toContainText('Fresh One')
    expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!).raw.projects).toHaveLength(2)
  }
})
