import { useSyncExternalStore } from 'react'

/** The browser's own offer to install the app. Not in the standard types yet. */
interface InstallOffer extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallState {
  offer: InstallOffer | null
  installed: boolean
}

const standalone = window.matchMedia('(display-mode: standalone)')
let state: InstallState = {
  offer: null,
  installed: standalone.matches || (navigator as { standalone?: boolean }).standalone === true,
}
const listeners = new Set<() => void>()

function update(change: Partial<InstallState>) {
  state = { ...state, ...change }
  listeners.forEach((listener) => listener())
}

/** Listens from the start, because the browser makes its offer only once. */
export function startInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    update({ offer: event as InstallOffer })
  })
  window.addEventListener('appinstalled', () => update({ offer: null, installed: true }))
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The app works the same without it. Only some older browsers need it for installing.
    })
  }
}

export async function install(offer: InstallOffer) {
  // An offer works once. The browser makes a new one later if the person says no.
  update({ offer: null })
  await offer.prompt()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useInstall(): InstallState {
  return useSyncExternalStore(subscribe, () => state)
}
