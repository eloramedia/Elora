import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { allowSound, ring } from './ring.ts'
import { friendlyError, supabase } from './supabase.ts'

export interface Alert {
  id: string
  title: string
  body: string
  link: string | null
  created_at: string
  read_at: string | null
}

interface Alerts {
  /** The newest ones. Empty until they have loaded. */
  alerts: Alert[] | null
  unread: number
  error: string | null
  /** The alert that has just come in, shown on top of the page for a moment. */
  arrived: Alert | null
  dismiss: () => void
  check: () => Promise<void>
  /** Marks these as read, or all of them. */
  markRead: (ids?: string[]) => Promise<void>
}

const AlertsContext = createContext<Alerts | null>(null)

const MOST = 50
const EVERY = 30 * 1000
const SHOWN_FOR = 8 * 1000

/** Looks for new alerts while the app is open, and rings when one comes in. */
export function AlertsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [alerts, setAlerts] = useState<Alert[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [arrived, setArrived] = useState<Alert | null>(null)
  const known = useRef<Set<string> | null>(null)

  const check = useCallback(async () => {
    const { data, error: problem } = await supabase()
      .from('notifications')
      .select('id, title, body, link, created_at, read_at')
      .order('created_at', { ascending: false })
      .limit(MOST)
      .returns<Alert[]>()
    if (problem) return setError(friendlyError(problem))
    setError(null)
    setAlerts(data)
    const before = known.current
    known.current = new Set([...(before ?? []), ...data.map((alert) => alert.id)])
    const fresh = before && data.find((alert) => !alert.read_at && !before.has(alert.id))
    if (fresh) {
      setArrived(fresh)
      ring()
    }
  }, [])

  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') void check()
    }
    // The first look waits for the page itself, which matters more.
    const first = setTimeout(look, 0)
    const timer = setInterval(look, EVERY)
    const stopSound = allowSound()
    const onMessage = ({ data }: MessageEvent<{ type?: string; link?: string }>) => {
      if (data?.type === 'alert') void check()
      if (data?.type === 'open' && data.link) navigate(data.link)
    }
    document.addEventListener('visibilitychange', look)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      stopSound()
      document.removeEventListener('visibilitychange', look)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [check, navigate])

  useEffect(() => {
    if (!arrived) return
    const timer = setTimeout(() => setArrived(null), SHOWN_FOR)
    return () => clearTimeout(timer)
  }, [arrived])

  const markRead = useCallback(async (ids?: string[]) => {
    const now = new Date().toISOString()
    setAlerts(
      (current) =>
        current?.map((alert) =>
          !alert.read_at && (!ids || ids.includes(alert.id)) ? { ...alert, read_at: now } : alert,
        ) ?? null,
    )
    const change = supabase().from('notifications').update({ read_at: now }).is('read_at', null)
    const { error: problem } = await (ids ? change.in('id', ids) : change)
    if (problem) setError(friendlyError(problem))
  }, [])

  const value = useMemo<Alerts>(
    () => ({
      alerts,
      unread: alerts?.filter((alert) => !alert.read_at).length ?? 0,
      error,
      arrived,
      dismiss: () => setArrived(null),
      check,
      markRead,
    }),
    [alerts, error, arrived, check, markRead],
  )
  return <AlertsContext value={value}>{children}</AlertsContext>
}

export function useAlerts(): Alerts {
  const alerts = useContext(AlertsContext)
  if (!alerts) throw new Error('useAlerts needs an AlertsProvider above it')
  return alerts
}
