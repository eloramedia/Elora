import { useSyncExternalStore } from 'react'

/** The browser's own offer to install the app. Not in the standard types yet. */
interface InstallOffer extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallState {
  offer: InstallOffer | null
  installed: boolean
  /** The bar that offers the app stays away: it is installed, or the person closed it. */
  hidden: boolean
}

const standalone = window.matchMedia('(display-mode: standalone)')
const installed = standalone.matches || (navigator as { standalone?: boolean }).standalone === true
const HIDDEN_KEY = 'elora-install'

/** Which steps fit. An iPad says it is a Mac, but a Mac has no touch screen. */
export const device = (() => {
  const { userAgent, maxTouchPoints } = navigator
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'iphone'
  return /Android/.test(userAgent) ? 'android' : 'computer'
})()

function remembered(): string | null {
  try {
    return localStorage.getItem(HIDDEN_KEY)
  } catch {
    return null
  }
}

function remember(value: 'installed' | 'closed' | null) {
  try {
    if (value) localStorage.setItem(HIDDEN_KEY, value)
    else localStorage.removeItem(HIDDEN_KEY)
  } catch {
    // Private windows may refuse. The bar then comes back next time.
  }
}

let state: InstallState = { offer: null, installed, hidden: installed || remembered() !== null }
const listeners = new Set<() => void>()

function update(change: Partial<InstallState>) {
  state = { ...state, ...change }
  listeners.forEach((listener) => listener())
}

/** Listens from the start, because the browser makes its offer only once. */
export function startInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    // The browser only offers what is not installed, so an earlier install is gone.
    if (remembered() === 'installed') remember(null)
    update({ offer: event as InstallOffer, hidden: remembered() !== null })
  })
  const done = () => {
    remember('installed')
    update({ offer: null, installed: true, hidden: true })
  }
  window.addEventListener('appinstalled', done)
  // The same browser can open the link again later, next to the installed app.
  if (installed) remember('installed')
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

export function closeInstallBar() {
  remember('closed')
  update({ hidden: true })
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
