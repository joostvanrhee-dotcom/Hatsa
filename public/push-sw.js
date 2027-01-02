// Onderdeel van de service worker: toont meldingen, ook als Hatsa! dicht is.
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data.json() } catch { /* onleesbaar: dan een algemene melding, want iOS eist dat er iets verschijnt */ }
  event.waitUntil(self.registration.showNotification(d.title || 'Hatsa!', { body: d.body || 'Er is iets nieuws.', tag: d.tag, icon: 'icon-192.png', data: { path: d.path || '/', id: d.tag } }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const { path, id } = event.notification.data
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    // Staat Hatsa! al open, dan niet opnieuw laden: er kan een training bezig zijn
    if (open) { open.postMessage({ open: path, id }); await open.focus() } else await self.clients.openWindow(`${self.registration.scope}#${path}${id ? `${path.includes('?') ? '&' : '?'}melding=${encodeURIComponent(id)}` : ''}`)
  })())
})
