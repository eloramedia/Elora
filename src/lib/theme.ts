import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const KEY = 'theme'
const device = window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

// Storage can be blocked by the browser. The theme then lasts until the page closes.
let chosen: Theme | null = readSaved()

function readSaved(): Theme | null {
  try {
    const saved = localStorage.getItem(KEY)
    return saved === 'light' || saved === 'dark' ? saved : null
  } catch {
    return null
  }
}

function getTheme(): Theme {
  return chosen ?? (device.matches ? 'dark' : 'light')
}

function apply() {
  document.documentElement.classList.toggle('dark', getTheme() === 'dark')
  listeners.forEach((listener) => listener())
}

/** Follows the device until the person chooses a mode themselves. */
export function startTheme() {
  device.addEventListener('change', apply)
  apply()
}

export function setTheme(theme: Theme) {
  chosen = theme
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // See the note on `chosen`.
  }
  apply()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme)
}
