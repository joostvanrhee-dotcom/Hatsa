import { A, expect, login, test } from './fixtures'
import { sessionFor } from '../fakeSupabase'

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
    await app.getByRole('navigation').getByRole('link', { name: tab }).click()
    await expect(app.getByRole('heading', { level: 1, name: tab })).toBeVisible()
  }
  await expect(app.getByText('Verbonden met de database', { exact: true })).toBeVisible()
  await app.getByLabel('Naam', { exact: true }).fill('Annet')
  await app.getByRole('button', { name: 'Naam opslaan' }).click()
  await expect(app.getByText('Opgeslagen.')).toBeVisible()
  await app.screenshot({ path: 'test-results/schermen/profiel.png' })
  await app.reload()
  await expect(app.getByLabel('Naam', { exact: true })).toHaveValue('Annet')
  await app.getByRole('button', { name: 'Uitloggen' }).click()
  await expect(app.getByRole('button', { name: 'Inloggen' })).toBeVisible()
  expect(await app.evaluate(async () => [Object.keys(localStorage), (await indexedDB.databases()).filter((d) => d.name?.startsWith('hatsa')).length])).toEqual([[], 0])
})

test('opent zonder internet, ook met een verlopen login', async ({ app, context, world }) => {
  await login(app)
  await app.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'))
  await app.evaluate((s) => localStorage.setItem('hatsa-auth', JSON.stringify(s)), sessionFor(A, 'anna@example.com', -7200))
  world.net.off = true
  await context.setOffline(true)
  await app.reload()
  await expect(app.getByRole('navigation')).toBeVisible({ timeout: 3000 })
  await app.getByRole('navigation').getByRole('link', { name: 'Profiel' }).click()
  await expect(app.getByLabel('Naam', { exact: true })).toHaveValue('Anna')
  await expect(app.getByText('Geen internet')).toBeVisible()
  await expect(app.getByRole('button', { name: 'Uitloggen' })).toBeDisabled()
  // laadt echt uit de offline opslag; faalt als het lettertype daar ontbreekt
  expect(await app.evaluate(async () => (await document.fonts.load('16px "Figtree Variable"', 'Hatsa')).map((f) => f.status))).toEqual(['loaded'])
})

test('past op een smalle iPhone en zoomt niet in bij invoer', async ({ app }) => {
  await app.setViewportSize({ width: 320, height: 568 })
  await login(app)
  for (const tab of ['Feed', 'Trainen', 'Stats', 'Profiel']) {
    await app.getByRole('navigation').getByRole('link', { name: tab }).click()
    expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
  const sizes = await app.locator('input:not([type=file])').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)))
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16)
})
