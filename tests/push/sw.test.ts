import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

/** Speelt een melding en een tik erop na, met Hatsa! open of dicht. */
async function tap(message: object, open: boolean) {
  const on: Record<string, (e: object) => void> = {}, out: unknown[] = []; let shown: { data: object } | undefined, work: Promise<unknown> | undefined
  const page = { postMessage: (m: object) => out.push(m), focus: async () => {} }
  const self = { addEventListener: (name: string, f: (e: object) => void) => { on[name] = f }, registration: { scope: 'https://x/', showNotification: async (_: string, o: { data: object }) => { shown = o } },
    clients: { matchAll: async () => (open ? [page] : []), openWindow: async (u: string) => { out.push(u) } } }
  new Function('self', readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf8'))(self)
  const waitUntil = (p: Promise<unknown>) => { work = p }
  on.push({ data: { json: () => message }, waitUntil }); await work
  on.notificationclick({ notification: { close() {}, data: shown!.data }, waitUntil }); await work
  return out
}
it('een tik geeft door welke melding het was, open of dicht', async () => {
  expect(await tap({ title: 'x', path: '/trainen', tag: 'abc' }, true)).toEqual([{ open: '/trainen', id: 'abc' }])
  expect(await tap({ title: 'x', path: '/trainen', tag: 'abc' }, false)).toEqual(['https://x/#/trainen?melding=abc'])
  expect(await tap({ title: 'x', path: '/sessie/1?reacties=1', tag: 'abc' }, false)).toEqual(['https://x/#/sessie/1?reacties=1&melding=abc'])
  expect(await tap({}, false)).toEqual(['https://x/#/'])
})
