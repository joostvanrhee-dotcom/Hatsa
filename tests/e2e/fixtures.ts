import { expect, test as base, type BrowserContext, type Page } from '@playwright/test'
import { A, B, freshDb } from '../db/harness'
import { FakeSupabase, sessionFor } from '../fakeSupabase'

export { A, B, expect }
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
type World = { db: Awaited<ReturnType<typeof freshDb>>['db']; server: FakeSupabase; net: { off: boolean }; tiles: { url: string; from?: string }[]; attach: (c: BrowserContext) => Promise<void>; n: (table: string, where?: string) => Promise<number> }

export const test = base.extend<{ world: World; app: Page }>({
  world: async ({}, use) => {
    const { db, as } = await freshDb(), server = new FakeSupabase(as), net = { off: false }
    await db.exec(`update profiles set display_name = 'Bo' where id = '${B}'`)
    const extra: BrowserContext[] = [], tiles: World['tiles'] = []
    const attach = async (c: BrowserContext) => { extra.push(c)
    // Nooit de echte kaartdienst belasten met tests
    await c.route('https://tile.openstreetmap.org/**', (route) => { tiles.push({ url: route.request().url(), from: route.request().headers()['referer'] }); return net.off ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8ede4" stroke="#c9d2c2"/></svg>' }) })
    await c.route('https://test.supabase.co/**', async (route) => {
      if (net.off) return route.abort('internetdisconnected')
      const r = route.request(), url = r.url()
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (url.includes('grant_type=password')) {
        const { email, password } = r.postDataJSON()
        return password === 'goed-wachtwoord' ? route.fulfill({ headers: cors, json: sessionFor(email.startsWith('b') ? B : A, email) })
          : route.fulfill({ status: 400, headers: { ...cors, 'x-supabase-api-version': '2024-01-01' }, json: { code: 'invalid_credentials', message: 'x' } })
      }
      if (url.includes('/auth/')) return route.fulfill({ status: 204, headers: cors })
      const out = await server.handle({ method: r.method(), url, headers: await r.allHeaders(), body: r.postDataBuffer()?.length ? (/json/.test(r.headers()['content-type'] ?? '') ? r.postData() : r.postDataBuffer()) : null })
      return out.raw ? route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: Buffer.from(out.raw) })
        : out.status === 204 ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ status: out.status, headers: cors, json: out.body })
    }) }
    await use({ db, server, net, tiles, attach, n: async (t, w = 'true') => Number((await db.query<{ n: number }>(`select count(*) n from ${t} where ${w}`)).rows[0].n) })
    await Promise.all(extra.map((c) => c.close().catch(() => {})))
    await db.close()
  },
  app: async ({ page, context, world }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()) })
    await world.attach(context)
    await use(page)
    expect(errors).toEqual([])
  },
})

export async function login(page: Page, email = 'anna@example.com') {
  await page.goto('/')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Wachtwoord').fill('goed-wachtwoord')
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Hatsa!' })).toBeVisible()
  await expect(page.getByRole('navigation')).toBeVisible()
}
export const shot = (page: Page, name: string, fullPage = false) => page.screenshot({ path: `test-results/schermen/${name}.png`, fullPage })
export const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
export const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name }).click()
export const yes = (page: Page, name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
