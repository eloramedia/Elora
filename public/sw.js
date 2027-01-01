// Lets browsers install the app, and shows alerts when the app is closed.
// It stores nothing, so people always see the latest version and live data.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})

const openWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

self.addEventListener('push', (event) => {
  const alert = event.data?.json() ?? {}
  event.waitUntil(
    openWindows().then((windows) => {
      const looking = windows.filter((window) => window.visibilityState === 'visible')
      // An open app plays its own sound.
      looking.forEach((window) => window.postMessage({ type: 'alert' }))
      return self.registration.showNotification(alert.title ?? 'Elora Media Tracker', {
        body: alert.body,
        icon: '/icon-192.png',
        tag: alert.id,
        silent: looking.length > 0,
        data: { link: alert.link },
      })
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data?.link
  const address = new URL(
    link?.startsWith('/') && !link.startsWith('//') ? link : '/notifications',
    self.location.origin,
  )
  event.waitUntil(
    openWindows().then(async ([window]) => {
      if (!window) return self.clients.openWindow(address.href)
      await window.focus()
      window.postMessage({ type: 'open', link: address.pathname })
    }),
  )
})
