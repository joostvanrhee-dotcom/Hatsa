import { fitFile, runFile, zipFile } from '../fit'
import sharp from 'sharp'
import { A, B, btn, expect, login, shot, tab, test, yes } from './fixtures'

const start = async (app: import('@playwright/test').Page, name: RegExp) => { await tab(app, 'Trainen'); await btn(app, name).click() }
const val = (app: import('@playwright/test').Page, label: string) => app.getByRole('textbox', { name: label, exact: true })

test('legday loggen, daarna is een gelijke set één tik', async ({ app, world }) => {
  await login(app); await start(app, /^Legday/)
  await expect(app.getByText('Eerste keer')).toBeVisible(); await expect(btn(app, 'Set 1 opslaan')).toBeDisabled()
  await val(app, 'kg').fill('62,5'); await val(app, 'reps').fill('8'); await btn(app, 'Set 1 opslaan').dblclick()
  await expect(btn(app, 'Set 2 opslaan')).toBeVisible(); await expect(val(app, 'kg')).toHaveValue('62,5')
  await app.waitForTimeout(550); await btn(app, 'Set 2 opslaan').click(); await app.waitForTimeout(550); await btn(app, 'Set 3 opslaan').click(); await app.waitForTimeout(550)
  await btn(app, 'Oefening afvinken').click(); await expect(app.getByRole('heading', { name: 'Leg Press' })).toBeVisible(); await expect(btn(app, /^Squat Klaar/)).toBeVisible(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden')
  await expect(app.getByText('1.500 kg')).toBeVisible(); await shot(app, 'klaar'); await btn(app, 'Naar de feed').click()
  await expect(app.getByRole('link', { name: /Legday/ })).toBeVisible()
  await expect.poll(() => world.n('workout_sets')).toBe(3)
  await start(app, /^Legday/); await expect(app.getByText('Vorige keer 62,5 kg x 8, 62,5 kg x 8, 62,5 kg x 8')).toBeVisible()
  await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 62,5 kg x 8, gelogd/)).toBeVisible(); await shot(app, 'log')
  // wijzigen en verwijderen van een set
  await btn(app, /^Set 1,/).click(); await btn(app, 'kg meer').click(); await app.waitForTimeout(550); await btn(app, 'Set opslaan').click(); await expect(btn(app, /^Set 1, 65 kg/)).toBeVisible(); await expect(val(app, 'kg')).toHaveValue('65')
  await btn(app, /^Set 1,/).click(); await btn(app, 'Set verwijderen').click(); await expect(btn(app, 'Set 1 opslaan')).toBeVisible()
})

test('zonder internet loggen en herladen: alles komt één keer aan', async ({ app, context, world }) => {
  await login(app); await app.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated'))
  await tab(app, 'Trainen'); await expect(btn(app, /^Core/)).toBeVisible()
  world.net.off = true; await context.setOffline(true); await btn(app, /^Core/).click()
  await val(app, 'seconden').fill('45'); await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 45 sec/)).toBeVisible()
  await app.goto('/'); await app.reload(); await btn(app, 'Core hervatten').click()
  await expect(btn(app, /^Set 1, 45 sec/)).toBeVisible(); await btn(app, 'Set 2 opslaan').click(); await expect(btn(app, /^Set 2, 45 sec/)).toBeVisible()
  await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await expect(app.getByText(/Bewaard op deze telefoon/)).toBeVisible()
  expect(await world.n('workouts')).toBe(0); world.net.off = false; await context.setOffline(false)
  await expect.poll(() => world.n('workout_sets')).toBe(2); expect([await world.n('workouts', 'ended_at is not null'), await world.n('workout_exercises')]).toEqual([1, 5])
})

test('samen op één telefoon, en de ander ziet het in het eigen account', async ({ app, world, browser }) => {
  await login(app); await tab(app, 'Trainen'); await app.getByRole('switch', { name: /Samen met Bo/ }).check(); await btn(app, /^Full body/).click()
  const who = app.getByRole('group', { name: 'Wie' }).locator('[aria-pressed=true]')
  for (const [i, kg] of [['1', '80'], ['1', '45'], ['2', ''], ['2', '']]) {
    await expect(who).toHaveText(kg === '80' ? 'Anna' : kg === '45' ? 'Bo' : /Anna|Bo/)
    if (kg) await val(app, 'kg').fill(kg)
    await btn(app, `Set ${i} opslaan`).click(); await app.waitForTimeout(550)
  }
  await shot(app, 'samen'); await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await expect(app.getByRole('heading', { name: 'Bo', exact: true })).toBeVisible()
  // de ander ziet de training pas als het afronden ook verstuurd is
  await expect.poll(() => world.n('workouts', 'ended_at is not null')).toBe(2)
  const rows = `workout_sets s join workout_exercises e on e.id = s.workout_exercise_id join workouts w on w.id = e.workout_id`
  await expect.poll(async () => [await world.n(rows, `w.user_id = '${A}' and weight_kg = 80`), await world.n(rows, `w.user_id = '${B}' and weight_kg = 45 and entered_by = '${A}'`)]).toEqual([2, 2])
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com')
  await bo.getByRole('link', { name: /^Bo met Anna.*Full body/ }).click(); await expect(bo.getByText('Ingevoerd door Anna')).toBeVisible(); await shot(bo, 'detail'); await expect(bo.getByRole('link', { name: 'Wijzigen' })).toBeVisible(); await c.close()
})

test('cardio: stairmaster en incline walking met twee blokken', async ({ app, world }) => {
  await login(app); await start(app, /^Incline walking/)
  await val(app, 'minuten').fill('20'); await val(app, 'km/u').fill('5'); await val(app, '% helling').fill('12'); await expect(app.getByText('1,67 km, 199 hoogtemeters')).toBeVisible()
  await shot(app, 'cardio'); await btn(app, 'Blok 1 opslaan').click(); await app.waitForTimeout(550); await btn(app, 'Extra blok').click(); await val(app, '% helling').fill('8'); await app.waitForTimeout(550); await btn(app, 'Blok 2 opslaan').click()
  await app.waitForTimeout(550); await btn(app, 'Oefening afvinken').click(); await btn(app, 'Training afronden').click(); await expect(app.getByText('40 min')).toBeVisible(); await btn(app, 'Naar de feed').click()
  await start(app, /^Stairmaster/); await val(app, 'minuten').fill('25'); await val(app, 'level').fill('8'); await btn(app, 'Blok 1 opslaan').click(); await expect(btn(app, /25 min, level 8/)).toBeVisible()
  await expect.poll(() => world.n('workout_sets')).toBe(3)
})

test('lege training met eigen oefening, wisselen, volgorde, overslaan', async ({ app, world }) => {
  await login(app); await start(app, /^Lege training/); await btn(app, 'Oefening toevoegen').click()
  await app.getByRole('searchbox').fill('Landmine'); await btn(app, 'Eigen oefening maken').click(); await app.getByLabel('Spiergroep').selectOption('schouders'); await btn(app, 'Opslaan en toevoegen').click()
  await expect(app.getByRole('heading', { name: 'Landmine' })).toBeVisible()
  await btn(app, 'Oefening toevoegen').click(); await app.getByRole('searchbox').fill('bench'); await btn(app, 'Bench Press').click(); await expect(app.getByRole('heading', { name: 'Bench Press' })).toBeVisible()
  await app.getByText('Oefening aanpassen').click(); await shot(app, 'aanpassen'); 
  // Bij het verplaatsen mag de andere oefening niet even in beeld springen
  await app.evaluate(() => { const w = window as any; w.names = []; new MutationObserver(() => { const n = document.querySelector('.card h2')?.textContent; if (n && w.names.at(-1) !== n) w.names.push(n) }).observe(document.body, { childList: true, subtree: true, characterData: true }) })
  await btn(app, 'Omhoog').click(); await expect(btn(app, 'Omhoog')).toHaveCount(0); expect(await app.evaluate(() => (window as any).names)).toEqual(['Bench Press'])
  await expect(btn(app, 'Omlaag')).toBeVisible(); await btn(app, 'Wisselen').click(); await btn(app, 'Deadlift').first().click(); await expect(app.getByRole('heading', { name: 'Deadlift', exact: true })).toBeVisible()
  await app.getByText('Oefening aanpassen').click(); await btn(app, 'Overslaan').click(); await expect(app.getByRole('heading', { name: 'Landmine' })).toBeVisible(); await expect(app.getByText('Overgeslagen')).toBeVisible()
  await btn(app, 'Training weggooien').click(); await yes(app, 'Weggooien'); await expect(btn(app, 'Training starten')).toBeVisible(); await expect.poll(() => world.n('exercises', 'owner_id is not null')).toBe(1)
})

test('sjabloon maken en verwijderen, sessie bewerken en verwijderen, foto\'s', async ({ app, world }) => {
  const photo = { name: 'f.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#7a8ca5' } }).withExif({ IFD3: { GPSLatitude: '52/1 0/1 0/1' } }).jpeg().toBuffer() }
  await login(app); await tab(app, 'Trainen'); await btn(app, 'Aanpassen').click(); await app.getByRole('link', { name: 'Nieuw sjabloon' }).click(); await app.getByLabel('Naam').fill('Armen')
  for (const e of ['Hammer Curl', 'Tricep Pushdown']) { await btn(app, 'Oefening toevoegen').click(); await btn(app, e).click() }
  await btn(app, 'Tricep Pushdown omhoog').click(); await shot(app, 'sjabloon'); await btn(app, 'Opslaan').click(); await btn(app, /^Armen/).click(); await expect(app.getByRole('heading', { name: 'Tricep Pushdown' })).toBeVisible()
  await val(app, 'kg').fill('20'); await btn(app, 'Set 1 opslaan').click(); await app.getByLabel('Foto toevoegen').setInputFiles(photo); await expect(app.getByAltText('Foto bij de training')).toBeVisible()
  await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await btn(app, 'Naar de feed').click()
  await expect.poll(() => world.server.files.size).toBe(1); const meta = await sharp(Buffer.from([...world.server.files.values()][0])).metadata(); expect([meta.width, meta.height, meta.exif]).toEqual([1600, 1200, undefined])
  await expect(app.getByAltText('Foto van Anna')).toBeVisible(); await shot(app, 'feedkaart', true); await app.getByRole('link', { name: /Armen/ }).click(); await app.getByRole('link', { name: 'Wijzigen' }).click()
  await app.getByLabel('Notitie').fill('Ging lekker'); await app.getByLabel('Duur in minuten').fill('45'); await shot(app, 'bewerken', true); await btn(app, 'Klaar').click(); await expect(app.getByText('Ging lekker')).toBeVisible(); await expect(app.getByText('45 min')).toBeVisible()
  await btn(app, 'Training verwijderen').click(); await yes(app, 'Verwijderen'); await expect(app.getByText('Nog geen trainingen')).toBeVisible(); await expect.poll(() => world.n('workouts', 'deleted_at is not null')).toBe(1)
  await tab(app, 'Trainen'); await btn(app, 'Aanpassen').click(); await app.getByRole('link', { name: /Armen/ }).click(); await btn(app, 'Sjabloon verwijderen').click(); await yes(app, 'Verwijderen'); await expect.poll(() => world.n('templates', `user_id = '${A}'`)).toBe(6)
  await tab(app, 'Profiel'); await app.getByLabel('Foto kiezen', { exact: true }).setInputFiles(photo); await expect(app.getByAltText('Jouw openingsfoto')).toBeVisible(); await app.getByLabel('Bijschrift').fill('Eerst water. Dan Hatsa!'); await btn(app, 'Bijschrift opslaan').click(); await expect(app.getByText('Bijschrift opgeslagen.')).toBeVisible()
  // kort in beeld bij opstarten, daarna weg; niet bij wisselen van scherm
  await app.waitForFunction(() => localStorage.getItem('hatsa-opening')?.includes('Eerst water')); await tab(app, 'Feed'); await expect(app.getByAltText('Openingsfoto')).toHaveCount(0)
  await app.reload(); await expect(app.getByText('Eerst water. Dan Hatsa!')).toBeVisible(); await world.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, route, splits) values ($1, 'garmin', 'vandaag', 'running', now(), 2400, 6000, '', '[]')`, [A]); const open = app.getByRole('region', { name: 'Startscherm' }), height = () => open.evaluate((e) => parseFloat((e as HTMLElement).style.getPropertyValue('--y'))), first = await open.locator('.welcome').innerText(); expect(first).toMatch(/^Goede(nacht|morgen|middag|navond) Anna/)
  await app.waitForTimeout(3500); await expect(open).toBeVisible(); await shot(app, 'opening'); const rest = await height(); expect(rest).toBe(92)
  // Naast het blauw tikken of een klein stukje vegen is niet genoeg; halverwege zie je de app er al onder
  await app.mouse.click(200, 200); await app.waitForTimeout(800); expect(await height()).toBe(rest); await app.mouse.move(200, 700); await app.mouse.down(); await app.mouse.move(200, 600, { steps: 4 }); expect(await height()).toBe(rest + 100); await app.waitForTimeout(200); await app.mouse.up(); await expect.poll(height).toBe(rest)
  await app.mouse.move(200, 800); await app.mouse.down(); await app.mouse.move(200, 250, { steps: 8 }); expect(await height()).toBe(rest + 550); await shot(app, 'opening-halverwege'); await app.mouse.up(); await expect(open).toHaveCount(0, { timeout: 1500 }); await expect(app.getByRole('heading', { name: 'Hatsa!' })).toBeVisible()
  // Elke keer een andere regel; past ook op een klein scherm
  await app.setViewportSize({ width: 320, height: 568 }); await app.reload(); await expect(open.locator('.welcome')).toBeVisible(); await app.waitForTimeout(1200); expect(await open.locator('.welcome').innerText()).not.toBe(first); await expect(open.getByText('Vandaag al getraind. Lekker bezig.')).toBeVisible(); await expect(open.getByText('Veeg omhoog')).toBeInViewport({ ratio: 0.8 }); await shot(app, 'opening-smal'); await btn(app, 'Doorgaan naar Hatsa!').focus(); await app.keyboard.press('Enter'); await expect(open).toHaveCount(0); await app.setViewportSize({ width: 390, height: 844 })
  // Binnenkomen op een ander scherm, zoals via een melding: geen startscherm ervoor
  await tab(app, 'Meldingen'); await app.reload(); await expect(app.getByRole('heading', { name: 'Meldingen', exact: true })).toBeVisible(); await app.waitForTimeout(900); await expect(app.getByAltText('Openingsfoto')).toHaveCount(0)
  await start(app, /^Core/); await expect(btn(app, 'Set 1 opslaan')).toBeVisible(); await app.reload(); await expect(btn(app, 'Set 1 opslaan')).toBeVisible(); await expect(app.getByAltText('Openingsfoto')).toHaveCount(0)
})

test('importeren met voorbeeld en terugdraaien', async ({ app, world }) => {
  const file = { format: 'hatsa-import', version: 1, source: 'test', people: { Anna: [{ date: '2026-01-09', title: 'Legday', exercises: [{ slug: 'squat', sets: [{ weight_kg: 40, reps: 10 }] }, { slug: 'walking-lunge', sets: [{ weight_kg: 10 }] }, { slug: 'barbell-row', sets: [{ weight_kg: 40, reps: 12 }], check: 'De oefening stond er niet bij.' }] }], Bo: [{ date: '2026-01-02', title: 'Legday', exercises: [{ slug: 'squat', sets: [{ weight_kg: 25, reps: 8 }] }] }] } }
  await login(app); await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Oude trainingen importeren' }).click()
  await app.getByLabel('Bestand kiezen').setInputFiles({ name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }); await btn(app, 'Anna').click(); await expect(app.getByText('9 januari 2026')).toBeVisible(); await shot(app, 'import')
  expect(await world.n('workouts')).toBe(0); await btn(app, '1 training toevoegen').click(); await expect.poll(() => world.n('workout_sets')).toBe(2); expect(await world.n('workouts', `user_id = '${B}'`)).toBe(0)
  await btn(app, 'Import terugdraaien').click(); await yes(app, 'Terugdraaien'); await expect.poll(() => world.n('workouts', 'deleted_at is not null')).toBe(1)
})

test('logscherm past op de smalste iPhone', async ({ app }) => {
  await app.setViewportSize({ width: 320, height: 568 }); await login(app)
  for (const t of [/^Legday/, /^Incline walking/]) {
    await start(app, t); await expect(btn(app, 'Training weggooien')).toBeVisible(); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    expect(Math.min(...await app.locator('input:not([type=file])').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize))))).toBeGreaterThanOrEqual(16)
    await btn(app, 'Training weggooien').click(); await yes(app, 'Weggooien')
  }
})

test('feed met echte variatie past op smal scherm', async ({ app }) => {
  const sets = (n: number, v: object) => Array(n).fill(v), ex = (slug: string, v: object, n = 3) => ({ slug, sets: sets(n, v) })
  const file = { format: 'hatsa-import', version: 1, source: 'feed', people: { Anna: [
    { date: '2026-12-24', title: 'Legday', exercises: [ex('squat', { weight_kg: 55, reps: 6 }), ex('leg-extension', { weight_kg: 39, reps: 10 }), ex('glute-hyperextension', { weight_kg: 5, reps: 12 }), ex('romanian-deadlift', { weight_kg: 50, reps: 8 }), ex('hip-thrust', { weight_kg: 15, reps: 8 })] },
    { date: '2026-12-29', title: 'Incline walking', minutes: 45, exercises: [ex('incline-walking', { duration_s: 300, speed_kmh: 5.5, incline_pct: 10 }, 9)] }] } }
  await login(app); await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Oude trainingen importeren' }).click()
  await app.getByLabel('Bestand kiezen').setInputFiles({ name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }); await btn(app, 'Anna').click(); await btn(app, '2 trainingen toevoegen').click(); await expect(app.getByText('2 trainingen toegevoegd.')).toBeVisible()
  await tab(app, 'Feed'); await expect(app.getByText('En nog 1 oefening')).toBeVisible(); await expect(app.getByText('9 blokken, 45 min')).toBeVisible(); await shot(app, 'feedlijst', true)
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await shot(app, 'feedsmal', true)
  expect(await app.evaluate(() => [...document.querySelectorAll('.activity')].every((c) => { const r = c.getBoundingClientRect().right - 19; return [...c.querySelectorAll('dd, dt, li *')].every((x) => x.getBoundingClientRect().right <= r) }))).toBe(true)
})

test('stats: vooruitgang, periode, soorten oefeningen, de ander en lege schermen', async ({ app }) => {
  const day = (ago: number) => new Date(Date.now() - ago * 864e5).toISOString().slice(0, 10)
  const ex = (slug: string, v: object, n = 3) => ({ slug, sets: Array(n).fill(v) }), walk = (m: number) => ex('incline-walking', { duration_s: m * 60, speed_kmh: 5, incline_pct: 10 }, 1)
  const file = { format: 'hatsa-import', version: 1, source: 'stats', people: { Anna: [
    { date: day(150), title: 'Legday', exercises: [ex('squat', { weight_kg: 30, reps: 10 })] },
    { date: day(60), title: 'Legday', exercises: [ex('squat', { weight_kg: 40, reps: 10 }), ex('assisted-pull-up', { weight_kg: 32, reps: 8 }), ex('plank', { duration_s: 30 }), walk(20)] },
    { date: day(40), title: 'Legday', exercises: [ex('squat', { weight_kg: 45, reps: 10 }), ex('walking-lunge', { weight_kg: 10 }, 1)] },
    { date: day(10), title: 'Legday', minutes: 50, exercises: [ex('squat', { weight_kg: 50, reps: 8 }), ex('assisted-pull-up', { weight_kg: 27, reps: 8 }), ex('plank', { duration_s: 30 }), walk(30)] }] } }
  await login(app); await tab(app, 'Stats'); await expect(app.getByText('Nog niets te zien')).toBeVisible()
  await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Oude trainingen importeren' }).click()
  await app.getByLabel('Bestand kiezen').setInputFiles({ name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) }); await btn(app, 'Anna').click(); await btn(app, '4 trainingen toevoegen').click(); await expect(app.getByText('4 trainingen toegevoegd.')).toBeVisible()
  await tab(app, 'Stats'); await expect(app.getByText('Sterker in 2 van de 3 oefeningen')).toBeVisible(); await expect(app.getByText('10 kg zwaarder')).toBeVisible()
  const power = app.getByRole('region', { name: 'Kracht' })
  await expect(power.getByRole('img', { name: 'Squat, gewicht: van 40 naar 50 kg' })).toBeVisible(); await shot(app, 'stats', true)
  await btn(app, 'Volume').click(); await expect(app.getByText('1.200 kg volume')).toBeVisible()
  await btn(app, /^Assisted Pull-up/).click(); await expect(app.getByText('Lager is sterker')).toBeVisible(); await expect(power.getByText('5 kg minder hulp')).toBeVisible()
  await btn(app, /^Walking Lunge/).click(); await expect(btn(app, 'Volume')).toHaveCount(0)
  await btn(app, /^Squat/).click(); await expect(app.getByRole('region', { name: 'Kracht' }).locator('circle')).toHaveCount(3); await expect(app.getByText('vandaag').first()).toBeVisible(); await btn(app, /^Walking Lunge/).click()
  const cardio = app.getByRole('region', { name: 'Cardio' }); await expect(cardio.getByText('50 min en 4,2 km')).toBeVisible(); await expect(cardio.getByText('10 min langer')).toBeVisible()
  await expect(app.getByText('De 3 maanden ervoor')).toBeVisible(); await expect(app.getByText(/^Tijd:/)).toHaveCount(0)
  await btn(app, 'Alles').click(); await expect(btn(app, /^Squat/)).toContainText('20 kg zwaarder'); await btn(app, '4 weken').click(); await expect(app.getByText('Vanaf de tweede keer zie je hier je vooruitgang')).toBeVisible()
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await btn(app, 'Bo').click(); await expect(app.getByText('Nog niets te zien')).toBeVisible()
})

test('bestaande oefening anders loggen: Standing Calf Raise in seconden', async ({ app, world }) => {
  await login(app); await start(app, /^Legday/); await btn(app, /^Standing Calf Raise/).click()
  await val(app, 'kg').fill('40'); await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 40 kg/)).toBeVisible(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden')
  await tab(app, 'Trainen'); await btn(app, 'Aanpassen').click(); await app.getByRole('link', { name: 'Oefeningen aanpassen' }).click(); await app.getByRole('searchbox').fill('calf'); await btn(app, 'Standing Calf Raise').click()
  await expect(app.getByText(/Sets die al gelogd zijn, veranderen niet/)).toBeVisible(); await app.getByLabel('Hoe log je het?').selectOption('Seconden per set'); await shot(app, 'oefening'); await btn(app, 'Opslaan').click()
  await expect(app.getByRole('searchbox')).toBeVisible(); await app.getByRole('searchbox').fill('standing calf'); await expect(btn(app, 'Standing Calf Raise')).toHaveCount(1)
  await start(app, /^Legday/); await btn(app, /^Standing Calf Raise/).click(); await val(app, 'seconden').fill('45'); await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 45 sec/)).toBeVisible(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden')
  await btn(app, 'Naar de feed').click(); await expect(app.getByText('45 sec')).toBeVisible(); await expect(app.getByText('40 kg x 10')).toBeVisible()
  await tab(app, 'Stats'); await expect(app.getByText('Standing Calf Raise (seconden per set)')).toBeVisible(); await expect(app.getByText('Standing Calf Raise (gewicht en reps)')).toBeVisible()
  await expect.poll(() => world.n('exercises', 'owner_id is not null')).toBe(1)
  // ook tijdens een training
  await start(app, /^Upper body/); await app.getByText('Oefening aanpassen').click(); await btn(app, 'Anders loggen').click(); await app.getByLabel('Hoe log je het?').selectOption('Lichaamsgewicht en reps'); await btn(app, 'Opslaan').click(); await expect(app.getByRole('textbox', { name: 'extra kg' })).toBeVisible()
})

test('profielfoto in de feed, ook bij de ander', async ({ app, world, browser }) => {
  const photo = { name: 'p.jpg', mimeType: 'image/jpeg', buffer: await sharp({ create: { width: 900, height: 1600, channels: 3, background: '#7a8ca5' } }).withExif({ IFD3: { GPSLatitude: '52/1 0/1 0/1' } }).jpeg().toBuffer() }
  await login(app); await start(app, /^Core/); await val(app, 'seconden').fill('30'); await btn(app, 'Set 1 opslaan').click(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden')
  await tab(app, 'Profiel'); for (const label of ['Profielfoto kiezen', 'Andere profielfoto kiezen']) { await app.getByLabel(label, { exact: true }).setInputFiles(photo); await expect(app.getByText('Profielfoto opgeslagen.')).toBeVisible(); await expect(app.getByAltText('Profielfoto van Anna')).toBeVisible() }
  await shot(app, 'profielfoto'); expect(world.server.files.size).toBe(1); const m = await sharp(Buffer.from([...world.server.files.values()][0])).metadata(); expect([m.width, m.height, m.exif]).toEqual([400, 400, undefined])
  await tab(app, 'Feed'); await expect(app.getByAltText('Profielfoto van Anna')).toBeVisible(); await shot(app, 'feedprofiel')
  await expect.poll(() => world.n('workouts', 'ended_at is not null')).toBe(1)
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com'); await expect(bo.getByAltText('Profielfoto van Anna')).toBeVisible(); await c.close()
  await tab(app, 'Profiel'); await btn(app, 'Profielfoto weghalen').click(); await expect(app.getByText('Profielfoto weggehaald.')).toBeVisible(); expect(world.server.files.size).toBe(0); await tab(app, 'Feed'); await expect(app.getByAltText('Profielfoto van Anna')).toHaveCount(0)
})

test('afvinken: oranje bij bezig, groen bij klaar, ook met minder sets en na herladen', async ({ app }) => {
  const color = (name: RegExp) => btn(app, name).evaluate((e) => getComputedStyle(e).backgroundColor), green = 'rgb(221, 240, 228)', orange = 'rgb(252, 232, 207)'
  await login(app); await start(app, /^Legday/); await expect(btn(app, 'Oefening afvinken')).toHaveCount(0)
  await val(app, 'kg').fill('60'); await val(app, 'reps').fill('8'); await btn(app, 'Set 1 opslaan').click(); await expect(app.getByText('Bezig, nog niet afgevinkt')).toBeVisible()
  await btn(app, /^Leg Press/).click(); await expect(btn(app, /^Squat Bezig, 1 van 3/)).toBeVisible(); expect(await color(/^Squat/)).toBe(orange)
  await btn(app, /^Squat/).click(); await btn(app, 'Oefening afvinken').click(); await expect(app.getByRole('heading', { name: 'Leg Press' })).toBeVisible(); await expect(btn(app, /^Squat Klaar/)).toBeVisible(); expect(await color(/^Squat/)).toBe(green)
  await val(app, 'kg').fill('100'); await val(app, 'reps').fill('10'); await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 100 kg/)).toBeVisible(); await btn(app, /^Romanian Deadlift/).click(); await shot(app, 'afvinken')
  await app.reload(); await expect(btn(app, /^Squat Klaar/)).toBeVisible()
  await btn(app, /^Squat/).click(); await expect(btn(app, 'Verder met Leg Press')).toBeVisible(); await shot(app, 'afgevinkt')
  await btn(app, 'Extra set').click(); await expect(app.getByText('Bezig, nog niet afgevinkt')).toBeVisible(); await btn(app, 'Set 2 opslaan').click(); await expect(btn(app, /^Set 2,/)).toBeVisible()
  await btn(app, 'Afronden').click(); await expect(app.getByText(/Nog niet alles is afgevinkt/)).toBeVisible(); await yes(app, 'Afronden'); await expect(btn(app, 'Naar de feed')).toBeVisible()
})

test('samen afvinken: ieder voor zich, daarna door naar de volgende', async ({ app }) => {
  await login(app); await tab(app, 'Trainen'); await app.getByRole('switch', { name: /Samen met Bo/ }).check(); await btn(app, /^Full body/).click()
  const who = app.getByRole('group', { name: 'Wie' }).locator('[aria-pressed=true]'), first = await app.locator('.card h2').first().innerText()
  await val(app, 'kg').fill('80'); await val(app, 'reps').fill('8'); await btn(app, 'Set 1 opslaan').click(); await expect(who).toHaveText('Bo')
  await val(app, 'kg').fill('45'); await val(app, 'reps').fill('8'); await app.waitForTimeout(550); await btn(app, 'Set 1 opslaan').click(); await expect(who).toHaveText('Anna')
  await btn(app, 'Oefening afvinken').click(); await expect(who).toHaveText('Bo'); await btn(app, 'Oefening afvinken').click()
  await expect(who).toHaveText('Anna'); await expect(app.locator('.card h2').first()).not.toHaveText(first); await expect(btn(app, new RegExp(`^${first} Klaar`))).toBeVisible()
})

test('streak, kalender en maand- en jaaroverzicht', async ({ app }) => {
  await app.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'))
  const t = (date: string, title: string) => ({ date, title, exercises: [{ slug: 'squat', sets: Array(3).fill({ weight_kg: 50, reps: 10 }) }] })
  const file = (source: string, list: object[]) => ({ name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'hatsa-import', version: 1, source, people: { Anna: list } })) })
  const first = [t('2025-12-04', 'Oud'), t('2026-11-05', 'Pull'), t('2026-11-30', 'Push'), t('2026-12-09', 'Legday'), t('2026-12-16', 'Legday'), t('2026-12-22', 'Core')]
  await login(app); await tab(app, 'Stats'); await app.goto('/#/overzicht'); await expect(app.getByText('Nog niets te zien')).toBeVisible()
  for (const f of [file('een', first), file('twee', [t('2026-12-22', 'Push')])]) {
    await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Oude trainingen importeren' }).click(); await app.getByLabel('Bestand kiezen').setInputFiles(f)
    await btn(app, 'Anna').click(); await btn(app, /training(en)? toevoegen/).click(); await expect(app.getByText(/training(en)? toegevoegd/)).toBeVisible()
  }
  await tab(app, 'Feed'); await shot(app, 'feedstreak'); await app.getByRole('link', { name: '4 weken op rij' }).click()
  await expect(app.getByText('4 trainingen', { exact: true })).toBeVisible(); await expect(app.getByText('2 meer dan in november tot en met de 30e')).toBeVisible(); await expect(app.getByRole('cell', { name: '6.000 kg' })).toBeVisible(); await shot(app, 'maand')
  const y = async (l: ReturnType<typeof app.locator>) => (await l.boundingBox())!.y; expect(await y(app.locator('.calendar'))).toBeLessThan(await y(app.getByRole('heading', { name: 'Vooruitgang' }))); expect(await y(app.getByRole('heading', { name: 'Vooruitgang' }))).toBeLessThan(await y(app.getByRole('region', { name: 'Kracht' })))
  await btn(app, '22 december, 2 trainingen').click(); await expect(app.getByRole('region', { name: 'Trainingen op deze dag' }).getByRole('link')).toHaveCount(2)
  await btn(app, 'Vorige maand').click(); await btn(app, '5 november, 1 training').click(); await expect(app.getByRole('heading', { name: 'Pull' })).toBeVisible(); await app.goBack(); await expect(app.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  await app.getByRole('button', { name: 'Jaar', exact: true }).click(); await expect(app.getByText('5 meer dan in 2025 tot en met 30 december')).toBeVisible(); await expect(btn(app, 'Volgend jaar')).toBeDisabled(); await shot(app, 'jaar')
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await shot(app, 'jaarsmal', true)
  await btn(app, 'November, 2 trainingen').click(); await expect(app.getByRole('heading', { name: 'November 2026' })).toBeVisible(); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await btn(app, 'Bo').click(); await expect(app.getByText('Nog niets te zien')).toBeVisible()
})

test('garmin: koppelen, daarna staat alles in feed, stats, kalender en streak, ook bij de ander', async ({ app, world, browser }) => {
  await app.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'))
  const act = (id: number, typeKey: string, day: string, distance: number, duration: number) => ({ activityId: id, startTimeGMT: `${day} 08:00:00`, activityType: { typeKey }, duration, distance, elevationGain: 120, averageHR: 148, maxHR: 172 })
  const page = [act(5, 'running', '2026-12-29', 5000, 1659), act(4, 'road_biking', '2026-12-22', 42195, 5400), act(3, 'walking', '2026-12-17', 3210, 2400), act(2, 'trail_running', '2026-12-16', 10000, 3600), act(1, 'strength_training', '2026-12-15', 0, 3600)]
  const answer = (match: string, status: number, content: string) => world.db.query(`insert into extensions.answers values ($1, $2, $3) on conflict (match) do update set status = excluded.status, content = excluded.content`, [match, status, content])
  await login(app); await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Garmin' }).click(); await shot(app, 'garmin')
  await answer('key/token', 401, ''); await app.getByLabel('Garmin-sleutel').fill('foute-sleutel'); await btn(app, 'Koppelen').click(); await expect(app.getByText(/accepteert deze sleutel niet/)).toBeVisible()
  await answer('key/token', 200, 'tok'); await answer('limit=20', 200, JSON.stringify(page)); await btn(app, 'Koppelen').click(); await expect(app.getByRole('heading', { name: 'Gekoppeld' })).toBeVisible(); await expect(app.getByLabel('Garmin-sleutel')).toHaveCount(0)
  await tab(app, 'Feed'); await expect(app.getByText('5:32 /km')).toBeVisible(); await expect(app.getByRole('link', { name: '3 weken op rij' })).toBeVisible(); await expect(app.locator('.activity')).toHaveCount(4); await shot(app, 'feedgarmin')
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await app.setViewportSize({ width: 390, height: 844 })
  await app.getByText('5:32 /km').click(); await expect(app.getByText('Gemiddelde hartslag')).toBeVisible(); await expect(app.getByText('Uit Garmin Connect')).toBeVisible()
  await tab(app, 'Stats'); const run = app.getByRole('region', { name: 'Hardlopen' }); await expect(run.getByText('2 keer, 15 km')).toBeVisible(); await run.getByRole('button', { name: 'Tempo' }).click(); await expect(run.getByText('Lager is sneller')).toBeVisible(); await shot(app, 'statsgarmin', true)
  await expect(app.getByText('4 activiteiten', { exact: true })).toBeVisible(); await expect(app.getByRole('cell', { name: '42,2 km' })).toBeVisible(); await shot(app, 'maandgarmin', true)
  await btn(app, '17 december, 1 activiteit').click(); await expect(app.getByRole('heading', { name: 'Wandelen' })).toBeVisible()
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com'); await expect(bo.getByText('5:32 /km')).toBeVisible(); await expect(bo.locator('.streak')).toHaveCount(0)
  await tab(bo, 'Profiel'); await bo.getByRole('link', { name: 'Garmin' }).click(); await expect(bo.getByLabel('Garmin-sleutel')).toBeVisible()
  await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Garmin' }).click(); await btn(app, 'Garmin ontkoppelen').click(); await yes(app, 'Ontkoppelen'); await expect(app.getByLabel('Garmin-sleutel')).toBeVisible(); await tab(app, 'Feed'); await expect(app.locator('.activity')).toHaveCount(4)
})

test('zonder de nieuwe database-update blijft alles gewoon werken', async ({ app, world }) => {
  await world.db.exec(`drop function public.garmin_status(); drop trigger forget_route on external_activities; alter table external_activities drop column deleted_at`)
  await login(app); await start(app, /^Core/); await val(app, 'seconden').fill('30'); await btn(app, 'Set 1 opslaan').click(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await expect.poll(() => world.n('workouts', 'ended_at is not null')).toBe(1)
  await tab(app, 'Profiel'); await expect(app.getByText('Verbonden met de database')).toBeVisible(); await app.getByRole('link', { name: 'Garmin' }).click(); await expect(app.getByText('De koppeling is nog niet klaar in de database.')).toBeVisible()
})

test('kaartje: route komt vanzelf, ook bij de ander en zonder internet', async ({ app, world, browser }) => {
  await app.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'))
  const act = (id: number, typeKey: string, day: string) => ({ activityId: id, startTimeGMT: `${day} 08:00:00`, activityType: { typeKey }, duration: 1659, distance: 5000 })
  const answer = (match: string, status: number, content: string) => world.db.query(`insert into extensions.answers values ($1, $2, $3)`, [match, status, content])
  await answer('key/token', 200, 'tok'); await answer('limit=20', 200, JSON.stringify([act(3, 'running', '2026-12-29'), act(2, 'treadmill_running', '2026-12-28'), act(1, 'walking', '2026-12-27')]))
  await answer('files/activity/3', 200, zipFile('3.fit', runFile([350, 330, 320, 325, 334])).toString('base64')); await answer('files/activity/2', 200, zipFile('2.fit', fitFile([])).toString('base64')); await answer('files/activity/1', 200, Buffer.from('<html>kapot</html>, geen zipbestand').toString('base64'))
  await login(app); await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Garmin' }).click(); await app.getByLabel('Garmin-sleutel').fill('sleutel-123'); await btn(app, 'Koppelen').click(); await expect(app.getByRole('heading', { name: 'Gekoppeld' })).toBeVisible()
  await tab(app, 'Feed'); const map = app.getByRole('img', { name: 'Kaart van de route' }); await expect(map).toHaveCount(1); await expect.poll(() => world.n('external_activities', `route <> ''`)).toBe(1); await expect.poll(() => world.n('external_activities', `route = ''`)).toBe(1); expect(await world.n('external_activities', 'route is null')).toBe(1)
  await expect.poll(() => world.tiles.length).toBeGreaterThan(1); expect(world.tiles.every((t) => /^http:\/\/localhost:\d+\/$/.test(t.from ?? ''))).toBe(true); await expect.poll(() => map.locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(256); await shot(app, 'kaart')
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await app.setViewportSize({ width: 390, height: 844 })
  await app.locator('.activity').first().click(); await expect(app.getByRole('link', { name: '© OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright'); await expect(map).toBeVisible()
  const per = app.getByRole('region', { name: 'Per kilometer' }); await expect(per.getByRole('row')).toHaveCount(6); await expect(per.getByRole('row', { name: /^3, snelste 5:2\d/ })).toBeVisible(); await expect(per.getByRole('cell', { name: '145' })).toBeVisible(); await shot(app, 'kilometers', true)
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await app.setViewportSize({ width: 390, height: 844 })
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com'); await expect(bo.getByRole('img', { name: 'Kaart van de route' })).toHaveCount(1)
  await bo.locator('.activity').first().click(); await expect(bo.getByRole('region', { name: 'Per kilometer' }).getByRole('row')).toHaveCount(6)
  world.net.off = true; await tab(app, 'Feed'); await expect(map.locator('svg')).toBeVisible()
})

test('zonder migratie 0005 blijft het kaartje werken', async ({ app, world }) => {
  await world.db.exec(`drop function public.garmin_splits_save(uuid, jsonb); drop trigger forget_route on external_activities; alter table external_activities drop column splits; insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, route) values ('${A}', 'garmin', '9', 'running', now(), 1659, 5000, '_p~iF~ps|U_ulLnnqC_mqNvxq\`@')`)
  await login(app); await expect(app.getByRole('img', { name: 'Kaart van de route' })).toBeVisible(); await app.locator('.activity').click(); await expect(app.getByText('Uit Garmin Connect')).toBeVisible(); await expect(app.getByText('Per kilometer')).toHaveCount(0)
})

test('zonder migratie 0004 blijven activiteiten gewoon binnenkomen', async ({ app, world }) => {
  await world.db.exec(`drop function public.garmin_route_file(uuid); drop function public.garmin_route_save(uuid, text); drop trigger forget_route on external_activities; alter table external_activities drop column route, drop column splits; insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m) values ('${A}', 'garmin', '9', 'running', now(), 1659, 5000)`)
  await login(app); await expect(app.getByText('5:32 /km')).toBeVisible(); await expect(app.locator('.map')).toHaveCount(0)
})

test('het menu laat altijd één geopende tab zien, ook op onderliggende schermen', async ({ app }) => {
  await login(app); const open = app.locator('.tabbar a.active')
  for (const name of ['Trainen', 'Stats', 'Profiel', 'Feed']) { await tab(app, name); await expect(open).toHaveText(name); await expect(open).toHaveAttribute('aria-current', 'page') }
  await shot(app, 'menu')
  for (const [path, name] of [['overzicht', 'Stats'], ['garmin', 'Profiel'], ['oefeningen', 'Trainen']]) { await app.goto(`/#/${path}`); await expect(open).toHaveText(name) }
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await expect(app.locator('.tabbar')).toBeInViewport({ ratio: 1 }); await shot(app, 'menusmal')
})

test('lopende training: doorlopende balk op elk scherm, behalve in de training zelf', async ({ app }) => {
  await login(app); const bar = app.getByRole('link', { name: 'Sessie bezig, terug naar je training' }), x = () => app.locator('.ticker > div').evaluate((e) => e.getBoundingClientRect().x)
  await expect(bar).toHaveCount(0); await start(app, /^Core/); await expect(btn(app, 'Afronden')).toBeVisible(); await expect(bar).toHaveCount(0)
  for (const name of ['Trainen', 'Stats', 'Profiel', 'Feed']) { await tab(app, name); await expect(bar).toBeVisible() }
  const box = (await bar.boundingBox())!, menu = (await app.getByRole('navigation').boundingBox())!; expect(Math.abs(box.y + box.height - menu.y)).toBeLessThanOrEqual(1.5); expect(box.height).toBeGreaterThanOrEqual(44)
  const from = await x(); await app.waitForTimeout(500); expect(await x()).toBeLessThan(from); await app.waitForTimeout(1500); await shot(app, 'balk')
  await tab(app, 'Profiel'); await expect(app.getByRole('heading', { name: 'Profiel', exact: true })).toBeVisible()
  await expect.poll(() => app.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); return document.querySelector('main')!.lastElementChild!.getBoundingClientRect().bottom })).toBeLessThanOrEqual(box.y); await shot(app, 'balkprofiel')
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await app.emulateMedia({ reducedMotion: 'reduce' }); const still = await x(); await app.waitForTimeout(300); expect(await x()).toBe(still)
  await app.reload(); await bar.click(); await expect(btn(app, 'Afronden')).toBeVisible(); await expect(bar).toHaveCount(0)
  await val(app, 'seconden').fill('30'); await btn(app, 'Set 1 opslaan').click(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await expect(btn(app, 'Afronden')).toHaveCount(0); await tab(app, 'Feed'); await expect(app.locator('.activity')).toHaveCount(1); await expect(bar).toHaveCount(0)
})

test('meldingen: overzicht van de afgelopen maand, met stip tot je hem opent', async ({ app }) => {
  await app.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'))
  const t = (date: string, kg: number) => ({ date, title: 'Legday', exercises: [{ slug: 'squat', sets: Array(3).fill({ weight_kg: kg, reps: 10 }) }, { slug: 'hip-thrust', sets: [{ weight_kg: 60, reps: 8 }] }] })
  const file = { name: 'i.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'hatsa-import', version: 1, source: 'm', people: { Anna: [t('2026-10-28', 40), t('2026-11-18', 45), t('2026-11-25', 50), t('2026-12-09', 60)] } })) }
  await login(app); const dot = app.getByRole('navigation').getByRole('img', { name: 'Nieuw' }); await tab(app, 'Meldingen'); await expect(app.getByText('Nog geen meldingen')).toBeVisible(); await expect(dot).toHaveCount(0)
  await tab(app, 'Profiel'); await app.getByRole('link', { name: 'Oude trainingen importeren' }).click(); await app.getByLabel('Bestand kiezen').setInputFiles(file); await btn(app, 'Anna').click(); await btn(app, /trainingen toevoegen/).click(); await expect(app.getByText(/trainingen toegevoegd/)).toBeVisible()
  await expect(dot).toBeVisible(); await tab(app, 'Meldingen'); await expect(app.getByRole('main').getByRole('link')).toHaveCount(2); await shot(app, 'meldingen'); await app.getByRole('link', { name: /overzicht van november .* Nieuw$/ }).click()
  await expect(app.getByRole('heading', { name: 'November 2026' })).toBeVisible(); await expect(app.getByText('1 meer dan in oktober')).toBeVisible(); await expect(app.getByText('2 van de 30')).toBeVisible(); await expect(app.getByRole('region', { name: 'Vooruitgang' }).getByText('10 kg zwaarder')).toBeVisible(); await expect(dot).toHaveCount(0)
  await expect(app.locator('.tabbar a.active')).toHaveText('Meldingen'); await shot(app, 'maandoverzicht', true); await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await shot(app, 'maandoverzichtsmal')
  await btn(app, 'Bo').click(); await expect(app.getByText('Niets gelogd')).toBeVisible(); await btn(app, 'Terug').click(); await expect(app.getByRole('link', { name: /overzicht van november .* 2026$/ })).toBeVisible()
  await app.reload(); await expect(app.getByRole('heading', { name: 'Meldingen' })).toBeVisible(); await expect(dot).toHaveCount(0); await app.goto('/#/maand/2026-12'); await expect(app.getByText(/zodra de maand voorbij is/)).toBeVisible()
})

test('beweging: scherm schuift en alleen het nieuwe vinkje tekent zichzelf', async ({ app }) => {
  await login(app); await expect(app.getByRole('navigation')).toBeVisible(); await app.waitForTimeout(700)
  await app.evaluate(() => { const w = window as any; w.moves = []; addEventListener('animationstart', (e) => { if (!['ticker', 'verschijn'].includes(e.animationName)) w.moves.push(e.animationName) }, true) })
  const seen = () => app.evaluate(() => (window as any).moves.splice(0) as string[]), still = () => app.waitForTimeout(700)
  await tab(app, 'Stats'); await still(); expect(await seen()).toEqual(['verder']); await tab(app, 'Trainen'); await still(); expect(await seen()).toEqual(['terug'])
  await app.goBack(); await still(); expect(await seen()).toEqual([])
  await start(app, /^Legday/); await still(); await seen(); await val(app, 'kg').fill('60'); await val(app, 'reps').fill('8'); await btn(app, 'Set 1 opslaan').click(); await still(); expect(await seen()).toEqual(['teken'])
  await btn(app, 'Set 2 opslaan').click(); await still(); expect(await seen()).toEqual(['teken']); await expect(app.locator('.draw')).toHaveCount(1)
  // Een andere oefening openen en terug: niets tekent opnieuw
  await btn(app, /^Leg Press/).click(); await btn(app, /^Squat/).click(); await still(); expect(await seen()).toEqual([])
  await app.emulateMedia({ reducedMotion: 'reduce' }); await btn(app, 'Set 3 opslaan').click(); await tab(app, 'Feed'); await still(); expect(await seen()).toEqual([])
  await app.setViewportSize({ width: 320, height: 568 }); await app.emulateMedia({ reducedMotion: 'no-preference' }); await tab(app, 'Profiel'); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('schakelaar: het witte vlak glijdt naar de ander en ligt er precies op', async ({ app }) => {
  await login(app); await tab(app, 'Stats'); const sw = app.getByRole('group', { name: 'Van wie' }), thumb = sw.locator('i'); await expect(thumb).toHaveCount(1); await app.waitForTimeout(500)
  await app.evaluate(() => { const w = window as any; w.runs = []; addEventListener('transitionrun', (e) => { if ((e.target as Element).tagName === 'I') w.runs.push(e.propertyName) }, true) })
  const over = async (name: string) => { const a = (await thumb.boundingBox())!, b = (await sw.getByRole('button', { name }).boundingBox())!; return Math.max(Math.abs(a.x - b.x), Math.abs(a.width - b.width), Math.abs(a.y - b.y), Math.abs(a.height - b.height)) }
  const runs = () => app.evaluate(() => (window as any).runs.splice(0) as string[])
  expect(await over('Anna')).toBeLessThan(1); await sw.getByRole('button', { name: 'Bo' }).click(); await expect.poll(() => over('Bo')).toBeLessThan(1); expect(await runs()).toContain('transform')
  await app.setViewportSize({ width: 320, height: 568 }); await expect.poll(() => over('Bo')).toBeLessThan(1); await app.waitForTimeout(400); await runs()
  await app.emulateMedia({ reducedMotion: 'reduce' }); await sw.getByRole('button', { name: 'Anna' }).click(); await expect.poll(() => over('Anna')).toBeLessThan(1); expect(await runs()).toEqual([])
})

test('reageren: de ander krijgt een melding, leest hem en antwoordt', async ({ app, browser, world }) => {
  await world.db.exec(`insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, route, splits) values ('${B}', 'garmin', '9', 'running', now() - interval '1 hour', 1659, 5000, '', '[]')`)
  await login(app); await app.locator('.reply', { hasText: 'Reageren' }).click(); const box = app.getByRole('region', { name: 'Reacties' }), field = app.getByLabel('Je reactie')
  await expect(btn(app, 'Plaatsen')).toBeDisabled(); await field.fill('Wat een tempo, knap!'); await btn(app, 'Plaatsen').click(); await expect(box.getByText('Wat een tempo, knap!')).toBeVisible(); await expect(field).toHaveValue(''); await expect.poll(() => world.n('comments')).toBe(1)
  // Eigen reactie is geen melding voor jezelf
  await expect(app.getByRole('navigation').getByRole('img', { name: 'Nieuw' })).toHaveCount(0)
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com')
  const dot = bo.getByRole('navigation').getByRole('img', { name: 'Nieuw' }); await expect(dot).toBeVisible(); await expect(bo.getByText('1 reactie')).toBeVisible(); await shot(bo, 'reactiefeed')
  await tab(bo, 'Meldingen'); const note = bo.getByRole('link', { name: /reageerde bij Hardlopen/ }); await expect(note).toContainText('Wat een tempo, knap!'); await shot(bo, 'reactiemelding'); await note.click()
  await expect(bo.getByRole('region', { name: 'Reacties' }).getByText('Wat een tempo, knap!')).toBeInViewport(); await expect(dot).toHaveCount(0); await expect(bo.getByRole('button', { name: 'Verwijderen' })).toHaveCount(0)
  await bo.getByLabel('Je reactie').fill('Dank je! '.repeat(12)); await bo.getByRole('button', { name: 'Plaatsen' }).click(); await expect.poll(() => world.n('comments')).toBe(2); await shot(bo, 'reacties')
  await bo.setViewportSize({ width: 320, height: 568 }); expect(await bo.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await app.reload(); await expect(app.getByRole('navigation').getByRole('img', { name: 'Nieuw' })).toHaveCount(0); await expect(box.getByText(/Dank je!/)).toBeVisible()
  await box.getByRole('button', { name: 'Verwijderen' }).click(); await yes(app, 'Verwijderen'); await expect(box.getByText('Wat een tempo, knap!')).toHaveCount(0); await expect.poll(() => world.n('comments', `body = ''`)).toBe(1)
})

test('melding bij een training: Terug gaat weer naar Meldingen', async ({ app, world }) => {
  await world.db.exec(`insert into workouts (id, user_id, created_by, title, started_at, ended_at) values ('20000000-0000-4000-8000-000000000001', '${A}', '${A}', 'Legday', now() - interval '2 hours', now() - interval '1 hour'); insert into comments (id, user_id, workout_id, body) values ('20000000-0000-4000-8000-000000000002', '${B}', '20000000-0000-4000-8000-000000000001', 'Sterk')`)
  await login(app); await tab(app, 'Meldingen'); await app.getByRole('link', { name: /reageerde bij Legday/ }).click(); await expect(app.getByText('Sterk')).toBeVisible(); await btn(app, 'Terug').click(); await expect(app.getByRole('heading', { name: 'Meldingen' })).toBeVisible()
})

test('telefoonmeldingen: aanzetten, instellen, proefmelding en uitzetten', async ({ app, world }) => {
  // De bezorgdienst zelf bestaat niet in een testbrowser; toestemming en aanmelding zijn nagebootst
  const make = () => { const w = window as any
    w.sub = null; const fake = { endpoint: 'https://web.push.apple.com/test', toJSON: () => ({ keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'c'.repeat(22) } }), unsubscribe: async () => { w.sub = null; return true } }
    PushManager.prototype.getSubscription = async () => w.sub; PushManager.prototype.subscribe = async () => (w.sub = fake) as any
    Object.defineProperty(Notification, 'permission', { get: () => 'default' }); w.answer = 'denied'; Notification.requestPermission = async () => w.answer }
  await app.addInitScript(make); const card = app.getByRole('region', { name: 'Meldingen op deze telefoon' }), n = (q = 'true') => world.n('private.push_devices', q)
  await login(app); await tab(app, 'Profiel'); await expect(app.getByRole('heading', { name: 'Profielfoto' })).toBeVisible(); await expect(card).toHaveCount(0) // sleutel nog niet klaar
  await world.db.exec(`insert into private.push_key (public_key, secret_id) values ('B${'k'.repeat(86)}', gen_random_uuid())`); await tab(app, 'Feed'); await tab(app, 'Profiel')
  await card.getByRole('button', { name: 'Meldingen aanzetten' }).click(); await expect(card.getByText(/geen toestemming/)).toBeVisible(); expect(await n()).toBe(0)
  await app.evaluate(() => { (window as any).answer = 'granted' }); await card.getByRole('button', { name: 'Meldingen aanzetten' }).click(); await expect(card.getByText(/Staan aan/)).toBeVisible(); expect(await n(`user_id = '${A}'`)).toBe(1)
  await card.scrollIntoViewIfNeeded(); await shot(app, 'telefoonmeldingen'); await card.getByLabel('Na hoeveel dagen').selectOption('5 dagen'); await card.getByLabel('Om hoe laat').selectOption('20.00 uur'); await card.getByRole('switch', { name: 'Reacties van de ander' }).click(); await card.getByRole('switch', { name: 'Trainingen van de ander' }).click()
  await expect.poll(() => world.n('private.push_settings', 'days = 5 and hour = 20 and remind and not comments and not workouts')).toBe(1)
  await card.getByRole('button', { name: 'Proefmelding sturen' }).click(); await expect(card.getByText(/Verstuurd/)).toBeVisible(); expect(await world.n('private.push_queue')).toBe(1); await card.getByRole('button', { name: 'Proefmelding sturen' }).click(); await expect(card.getByText(/Wacht even/)).toBeVisible()
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await card.getByRole('button', { name: 'Uitzetten op deze telefoon' }).click(); await expect(card.getByRole('button', { name: 'Meldingen aanzetten' })).toBeVisible(); expect(await n()).toBe(0)
  // Uitloggen meldt de telefoon ook af
  await card.getByRole('button', { name: 'Meldingen aanzetten' }).click(); await expect.poll(() => n()).toBe(1); await btn(app, 'Uitloggen').click(); await expect(app.getByLabel('E-mail')).toBeVisible(); expect(await n()).toBe(0)
})

test('melding komt binnen in de service worker, en een tik opent het juiste scherm zonder herladen', async ({ app, context }) => {
  await context.grantPermissions(['notifications']); const cdp = await context.newCDPSession(app); let id = ''
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { for (const r of e.registrations) if (!r.isDeleted) id = r.registrationId }); await cdp.send('ServiceWorker.enable')
  await login(app); await app.waitForFunction(() => navigator.serviceWorker.ready.then((r) => r.active?.state === 'activated')); await expect.poll(() => id).not.toBe('')
  const shown = () => app.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => ({ title: x.title, body: x.body, path: x.data.path })))
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(app.url()).origin, registrationId: id, data: JSON.stringify({ title: 'Bo reageerde bij Legday', body: 'Knap', path: '/meldingen', tag: '1' }) })
  await expect.poll(shown).toEqual([{ title: 'Bo reageerde bij Legday', body: 'Knap', path: '/meldingen' }])
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(app.url()).origin, registrationId: id, data: 'onzin' }); await expect.poll(async () => (await shown()).length).toBe(2)
  await app.evaluate(() => { (window as any).same = true }); const say = (open: string) => app.evaluate((open) => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { open } })) }, open)
  await say('//evil.example'); await say('/trainen'); await expect(app.getByRole('heading', { name: 'Trainen' })).toBeVisible(); expect(await app.evaluate(() => (window as any).same)).toBe(true)
})

test('ongesteld aanvinken: volgende keer te zien bij de oefening, en nooit voor de ander', async ({ app, browser, world }) => {
  await login(app); await start(app, /^Legday/); const sw = app.getByRole('switch', { name: /^Ongesteld/ }); await expect(app.getByText('Eerste keer')).toBeVisible(); await expect(sw).toHaveCount(0)
  await tab(app, 'Profiel'); await sw.click(); await tab(app, 'Feed'); await btn(app, /hervatten/).click(); await expect(sw).not.toBeChecked(); await sw.click(); await expect(sw).toBeChecked()
  await val(app, 'kg').fill('60'); await val(app, 'reps').fill('8'); await btn(app, 'Set 1 opslaan').click(); await expect(btn(app, /^Set 1, 60 kg/)).toBeVisible(); await btn(app, 'Afronden').click(); await yes(app, 'Afronden'); await expect.poll(() => world.n('period_marks', 'active')).toBe(1)
  await btn(app, 'Naar de feed').click(); await expect(app.getByText(/ongesteld/i)).toHaveCount(0); await app.getByRole('link', { name: /Legday/ }).click(); await expect(app.getByText('Je was ongesteld')).toBeVisible()
  // Volgende training: te zien bij de squat, niet bij een oefening zonder vorige keer, en het vinkje staat weer uit
  await start(app, /^Legday/); await expect(app.getByText('Toen was je ongesteld')).toBeVisible(); await expect(sw).not.toBeChecked(); await shot(app, 'ongesteld', true); await btn(app, /^Leg Press/).click(); await expect(app.getByText('Toen was je ongesteld')).toHaveCount(0)
  const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await world.attach(c); const bo = await c.newPage(); await login(bo, 'bo@example.com'); await tab(bo, 'Profiel'); await bo.getByRole('switch', { name: /^Ongesteld/ }).click(); await tab(bo, 'Feed')
  await bo.getByRole('link', { name: /Legday/ }).click(); await expect(bo.getByRole('heading', { name: 'Squat' })).toBeVisible(); await expect(bo.getByText(/ongesteld/i)).toHaveCount(0)
  expect(await bo.evaluate(async () => { const name = (await indexedDB.databases()).find((d) => d.name!.startsWith('hatsa-'))!.name!; return new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => { const q = r.result.transaction('period_marks').objectStore('period_marks').count(); q.onsuccess = () => { r.result.close(); ok(q.result) } } }) })).toBe(0)
})

test('bericht: hele tekst in Meldingen, stip tot je het scherm opent', async ({ app, world }) => {
  const long = 'Dit is een lang bericht dat op het vergrendelscherm niet helemaal past. '.repeat(4).trim()
  await world.db.query(`select private.notice_all('message', 'Een lief bericht', $1, '/meldingen')`, [long]); await world.db.query(`select private.notice_all('week', 'NIEUWE WEEK, TOEV TOEV TOEV', 'DIE SCHIJVEN DOOR HET DAK HEEN', '/trainen')`)
  await login(app); const dot = app.getByRole('navigation').getByRole('img', { name: 'Nieuw' }), main = app.getByRole('main'); await expect(dot).toBeVisible(); await tab(app, 'Meldingen'); await expect(main.getByText(long)).toBeVisible(); await expect(dot).toHaveCount(0); await expect(main.getByRole('img', { name: 'Nieuw' })).toHaveCount(2)
  const text = main.getByText(long); expect(await text.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true); await app.waitForTimeout(500); await shot(app, 'bericht'); await expect(main.getByRole('link')).toHaveCount(1)
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await main.getByRole('link', { name: /NIEUWE WEEK/ }).click(); await expect(app.getByRole('heading', { name: 'Trainen' })).toBeVisible(); await tab(app, 'Meldingen'); await expect(main.getByText(long)).toBeVisible(); await expect(main.getByRole('img', { name: 'Nieuw' })).toHaveCount(0)
})

test('hardlooppagina: vanuit Stats, per periode, met zones, snelste tijden en zonder het traplooptoestel', async ({ app, world }) => {
  await login(app); await tab(app, 'Stats'); await expect(app.getByRole('link', { name: 'Alles over hardlopen' })).toHaveCount(0)
  // Verzonnen loopjes: dagen geleden, meters, seconden, hartslag
  const runs = [[2, 6000, 2400, 150], [6, 6500, 2600, 150], [13, 7000, 2730, 150], [20, 7500, 2850, 150], [30, 6000, 2460, 150], [40, 6500, 2600, 150], [50, 3000, 1080, 160], [70, 9000, 3600, 140], [150, 15000, 6000, 150], [400, 10000, 4000, 150]]
  for (const [i, [ago, m, s, hr]] of runs.entries()) {
    const whole = Math.floor(m / 1000), splits = [...Array.from({ length: whole }, (_, k) => [1000, Math.round((s / m) * 1000 + (k % 3) * 6 - k), hr - 12 + k * 3]), [m - whole * 1000, 60, hr + 10]]
    await world.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, elevation_m, avg_hr, max_hr, route, splits) values ($1, 'garmin', $2, 'running', now() - make_interval(days => $3), $4, $5, 20, $6, $7, '', $8)`, [A, `r${i}`, ago, s, m, hr, hr + 19, i === 9 ? null : JSON.stringify(splits)])
  }
  await world.db.query(`insert into external_activities (user_id, source, external_id, sport, started_at, duration_s, distance_m, avg_hr, max_hr, route, splits) values ($1, 'garmin', 'trap', 'running', now() - interval '1 day', 1800, 500, 120, 150, '', '[]')`, [A])
  await app.reload(); await app.getByRole('link', { name: 'Alles over hardlopen' }).click(); const part = (name: string) => app.getByRole('region', { name, exact: true }); await expect(app.getByRole('heading', { name: 'Hardlopen', level: 1 })).toBeVisible()
  await expect(part('Laatste 4 weken').getByText('4 keer, 27 km')).toBeVisible(); await expect(part('Per week').locator('button')).toHaveCount(13); await expect(app.getByText(/1 activiteit telt hier niet mee/)).toBeVisible(); await expect(app.getByText(/Van 1 loop zijn/)).toBeVisible()
  await app.waitForTimeout(500); await app.screenshot({ path: 'test-results/schermen/hardlopen.png', fullPage: true })
  await part('Verloop').getByRole('button', { name: 'Conditie' }).click(); await expect(part('Verloop').getByText(/m per hartslag$/)).toBeVisible(); await part('Verloop').screenshot({ path: 'test-results/schermen/hardlopen-conditie.png' })
  await app.getByRole('button', { name: '1 jaar' }).click(); await expect(part('Per maand').locator('button')).toHaveCount(12); const bar = part('Per maand').locator('button').first(); await bar.click(); await expect(bar).toHaveAttribute('aria-pressed', 'true'); await expect(part('Per maand').getByText('Niet gelopen')).toBeVisible()
  await part('Alle loopjes').getByRole('button', { name: 'Alle 9 tonen' }).click(); await expect(part('Alle loopjes').getByRole('link')).toHaveCount(9)
  await app.getByRole('button', { name: 'Alles', exact: true }).click(); await expect(part('Uitschieters').getByRole('link', { name: /^Verste loop.*15 km/ })).toBeVisible()
  await app.setViewportSize({ width: 320, height: 568 }); expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320); await app.waitForTimeout(300); await app.screenshot({ path: 'test-results/schermen/hardlopen-smal.png', fullPage: true })
  await part('Snelste tijden').getByRole('link', { name: /^10 km/ }).click(); await expect(app.getByRole('region', { name: 'Per kilometer' })).toBeVisible(); await btn(app, 'Terug').click(); await expect(part('Uitschieters')).toBeVisible()
  await app.getByRole('group', { name: 'Van wie' }).getByRole('button', { name: 'Bo' }).click(); await expect(app.getByText('Nog geen loopjes')).toBeVisible()
})

test('coach: sleutel maken, kopiëren, vernieuwen en intrekken', async ({ app, world }) => {
  await app.context().grantPermissions(['clipboard-read', 'clipboard-write']); await login(app); await tab(app, 'Profiel')
  const card = app.getByRole('region', { name: 'Coach' }), field = card.getByLabel('Sleutel, alleen nu te zien'), works = async (k: string) => (await world.db.query<{ r: unknown }>(`select public.coach_read($1, '2026-01-01', '2026-01-02') r`, [k])).rows[0].r !== null
  await card.getByRole('button', { name: 'Sleutel maken' }).click(); const first = await field.inputValue(); expect(first).toMatch(/^hatsa_[0-9a-f]{64}$/)
  await card.getByRole('button', { name: 'Sleutel kopiëren' }).click(); await expect(card.getByText(/^Gekopieerd/)).toBeVisible(); expect(await app.evaluate(() => navigator.clipboard.readText())).toBe(first)
  await card.scrollIntoViewIfNeeded(); await card.screenshot({ path: 'test-results/schermen/coach.png' }); expect(await works(first)).toBe(true)
  // Na herladen is de sleutel weg, de toegang niet
  await app.reload(); await expect(card.getByText(/Laatst gelezen/)).toBeVisible(); await expect(field).toHaveCount(0)
  await card.getByRole('button', { name: 'Nieuwe sleutel maken' }).click(); await yes(app, 'Maken'); await expect(field).toBeVisible(); expect(await field.inputValue()).not.toBe(first); expect(await works(first)).toBe(false)
  const second = await field.inputValue(); await card.getByRole('button', { name: 'Toegang intrekken' }).click(); await yes(app, 'Intrekken'); await expect(card.getByText('De toegang is ingetrokken.')).toBeVisible(); await expect(field).toHaveCount(0); expect(await works(second)).toBe(false)
})

test('op een telefoonmelding tikken haalt het stipje weg, tenzij er nog iets openstaat', async ({ app, world }) => {
  const ids = [1, 2, 3, 4].map((n) => `20000000-0000-4000-8000-00000000000${n}`), act = '30000000-0000-4000-8000-000000000001'
  await world.db.query(`insert into external_activities (id, user_id, source, external_id, sport, started_at, duration_s, distance_m, route, splits) values ($1, $2, 'garmin', 'x', 'running', now(), 2400, 6000, '', '[]')`, [act, B])
  const say = (id: string, path: string) => world.db.query(`insert into notices (id, user_id, title, body, path) values ($1, $2, 'Bericht', 'x', $3)`, [id, A, path])
  await say(ids[0], `/activiteit/${act}`); await say(ids[1], '/trainen')
  await login(app); const dot = app.getByRole('navigation').getByRole('img', { name: 'Nieuw' }); await expect(dot).toBeVisible()
  const tap = (open: string, id: string) => app.evaluate((data) => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data })) }, { open, id })
  // Hatsa! stond open. Eén gelezen, de andere nog niet: het stipje blijft
  await tap(`/activiteit/${act}`, ids[0]); await expect(app).toHaveURL(new RegExp(act)); await app.waitForTimeout(500); await expect(dot).toBeVisible()
  await tap('/trainen', ids[1]); await expect(app.getByRole('heading', { name: 'Trainen' })).toBeVisible(); await expect(dot).toHaveCount(0)
  // Hatsa! was dicht, en het bericht komt pas bij het openen binnen
  await app.goto('about:blank'); await say(ids[2], '/trainen'); await app.goto(`/#/trainen?melding=${ids[2]}`); await expect(app).toHaveURL(/#\/trainen$/)
  await expect.poll(() => app.evaluate(async (id) => { const name = (await indexedDB.databases()).map((d) => d.name!).find((n) => n.startsWith('hatsa-'))!
    return new Promise((ok) => { const r = indexedDB.open(name); r.onsuccess = () => { const q = r.result.transaction('notices').objectStore('notices').get(id); q.onsuccess = () => { r.result.close(); ok(!!q.result) } } }) }, ids[2])).toBe(true)
  await app.waitForTimeout(300); await expect(dot).toHaveCount(0)
  // De training zelf bekijken, zonder op de melding te tikken, telt ook
  await say(ids[3], `/activiteit/${act}`); await app.reload(); await expect(dot).toBeVisible(); await tab(app, 'Feed'); await app.locator('.activity').first().click(); await expect(dot).toHaveCount(0)
})
