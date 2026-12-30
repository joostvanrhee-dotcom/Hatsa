import { expect, test as base, type Page } from '@playwright/test'

const ID = '00000000-0000-4000-8000-00000000000a'
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = (secondsLeft: number) => {
  const exp = Math.floor(Date.now() / 1000) + secondsLeft
  return {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ID, exp, role: 'authenticated' })}.eA`,
    refresh_token: 'r', token_type: 'bearer', expires_in: secondsLeft, expires_at: exp,
    user: { id: ID, aud: 'authenticated', email: 'anna@example.com', app_metadata: {}, user_metadata: {}, created_at: '2027-01-01T00:00:00Z' },
  }
}

const test = base.extend<{ app: Page }>({
  app: async ({ page }, use) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()) })
    let name = 'Anna'
    await page.route('https://test.supabase.co/**', async (route) => {
      const req = route.request(), url = req.url()
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (url.includes('grant_type=password'))
        return req.postDataJSON().password === 'goed-wachtwoord'
          ? route.fulfill({ headers, json: session(3600) })
          : route.fulfill({ status: 400, headers: { ...headers, 'x-supabase-api-version': '2024-01-01' }, json: { code: 'invalid_credentials', message: 'x' } })
      if (url.includes('/logout')) return route.fulfill({ status: 204, headers })
      if (url.includes('/profiles')) {
        if (req.method() === 'PATCH') name = req.postDataJSON().display_name
        return route.fulfill({ headers, json: [{ id: ID, display_name: name, share_weight: false }] })
      }
      return route.fulfill({ status: 404, headers, json: {} })
    })
    await use(page)
    expect(errors).toEqual([])
  },
})

async function login(page: Page) {
  await page.goto('/Hatsa/')
  await page.getByLabel('E-mail').fill('anna@example.com')
  await page.getByLabel('Wachtwoord').fill('goed-wachtwoord')
  await page.getByRole('button', { name: 'Inloggen' }).click()
  await expect(page.getByRole('heading', { name: 'Hatsa!' })).toBeVisible()
  await expect(page.getByRole('navigation')).toBeVisible()
}

test('fout wachtwoord geeft een duidelijke melding', async ({ app }) => {
  await app.goto('/Hatsa/')
  await app.getByLabel('E-mail').fill('anna@example.com')
  await app.getByLabel('Wachtwoord').fill('fout')
  await app.getByRole('button', { name: 'Inloggen' }).click()
  await expect(app.getByRole('alert')).toHaveText('E-mail of wachtwoord klopt niet.')
  await app.screenshot({ path: 'test-results/schermen/login.png' })
})

test('inloggen, alle schermen, naam wijzigen, herladen en uitloggen', async ({ app }) => {
  await login(app)
  await app.screenshot({ path: 'test-results/schermen/feed.png' })
  for (const tab of ['Trainen', 'Stats', 'Profiel']) {
    await app.getByRole('link', { name: tab }).click()
    await expect(app.getByRole('heading', { level: 1, name: tab })).toBeVisible()
  }
  await expect(app.getByText('Verbonden met de database')).toBeVisible()
  await app.getByLabel('Naam').fill('Annet')
  await app.getByRole('button', { name: 'Naam opslaan' }).click()
  await expect(app.getByText('Opgeslagen.')).toBeVisible()
  await app.screenshot({ path: 'test-results/schermen/profiel.png' })
  await app.reload()
  await expect(app.getByLabel('Naam')).toHaveValue('Annet')
  await app.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(app.getByRole('button', { name: 'Inloggen' })).toBeVisible()
  expect(await app.evaluate(() => Object.keys(localStorage))).toEqual([])
})

test('opent zonder internet, ook met een verlopen login', async ({ app, context }) => {
  await login(app)
  await app.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'))
  await app.evaluate((s) => localStorage.setItem('hatsa-auth', JSON.stringify(s)), session(-7200))
  await app.unroute('https://test.supabase.co/**')
  await context.setOffline(true)
  await app.reload()
  await expect(app.getByRole('navigation')).toBeVisible({ timeout: 3000 })
  await app.getByRole('link', { name: 'Profiel' }).click()
  await expect(app.getByLabel('Naam')).toHaveValue('Anna')
  await expect(app.getByText('Geen internet')).toBeVisible()
  await expect(app.getByRole('button', { name: 'Uitloggen' })).toBeDisabled()
  // laadt echt uit de offline opslag; faalt als het lettertype daar ontbreekt
  expect(await app.evaluate(async () => (await document.fonts.load('16px "Figtree Variable"', 'Hatsa')).map((f) => f.status))).toEqual(['loaded'])
})

test('past op een smalle iPhone en zoomt niet in bij invoer', async ({ app }) => {
  await app.setViewportSize({ width: 320, height: 568 })
  await login(app)
  for (const tab of ['Feed', 'Trainen', 'Stats', 'Profiel']) {
    await app.getByRole('link', { name: tab }).click()
    expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
  const sizes = await app.locator('input').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)))
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16)
})
