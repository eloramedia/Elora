import { useCallback, useEffect, useState } from 'react'
import { useLookups, type Lookups } from './lookups.tsx'
import { loadAll } from './load.ts'
import type { EventProfit } from './calc.ts'
import { friendlyError } from './supabase.ts'
import type { Row } from './types.ts'

/** What a page can load. event_profit is worked out by the database. */
interface Sources {
  expenses: Row[]
  purchases: Row[]
  logistics: Row[]
  client_payments: Row[]
  assignments: Row[]
  subscriptions: Row[]
  clients: Row[]
  events: Row[]
  records: Row[]
  video_metrics: Row[]
  event_profit: EventProfit[]
}
type Source = keyof Sources

export interface Books<S extends Source> {
  /** Empty until everything has loaded. */
  data: (Pick<Sources, S> & { lookups: Lookups }) | null
  error: string | null
  retry: () => void
}

/** Loads whole tables and the names that go with them. Pass a list that stays the same between renders. */
export function useBooks<S extends Source>(sources: readonly S[]): Books<S> {
  const lookups = useLookups()
  const { refresh } = lookups
  const [loaded, setLoaded] = useState<Pick<Sources, S> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    const all = sources.map(async (source) => [
      source,
      source === 'event_profit'
        ? await loadAll<EventProfit>(source, '*', ['event_date', 'event_id'])
        : await loadAll(source),
    ])
    Promise.all([Promise.all(all), refresh()])
      .then(([entries]) => {
        if (current) setLoaded(Object.fromEntries(entries) as Pick<Sources, S>)
      })
      .catch((problem: unknown) => {
        if (current) setError(friendlyError(problem))
      })
    return () => {
      current = false
    }
  }, [sources, refresh, attempt])

  const retry = useCallback(() => {
    setError(null)
    setAttempt((count) => count + 1)
  }, [])

  return { data: loaded && lookups.ready ? { ...loaded, lookups } : null, error, retry }
}
