import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { loadAll } from './load.ts'

export interface Person {
  id: string
  full_name: string | null
  email: string | null
  active: boolean
}
interface EventName {
  id: string
  title: string
  event_date: string
}
interface ClientName {
  id: string
  name: string
}
interface VideoName {
  id: string
  title: string
}

export type LinkKind = 'person' | 'event' | 'client' | 'video'

export interface Names {
  people: Person[]
  events: EventName[]
  clients: ClientName[]
  videos: VideoName[]
}

export interface Lookups extends Names {
  /** True once the names have loaded at least once. */
  ready: boolean
  /** Loads the names again. Throws when that fails. */
  refresh: () => Promise<Names>
  nameOf: (kind: LinkKind, id: string) => string | undefined
}

const LookupsContext = createContext<Lookups | null>(null)

export function personName(person: Person): string {
  return person.full_name?.trim() || person.email || 'No name yet'
}

const nothing: Names = { people: [], events: [], clients: [], videos: [] }

/** Keeps the names of people, events, clients and videos for dropdowns and lists. */
export function LookupsProvider({ children }: { children: ReactNode }) {
  const [names, setNames] = useState<Names | null>(null)

  const refresh = useCallback(async () => {
    const [people, events, clients, videos] = await Promise.all([
      loadAll<Person>('profiles', 'id, full_name, email, active'),
      loadAll<EventName>('events', 'id, title, event_date'),
      loadAll<ClientName>('clients', 'id, name'),
      loadAll<VideoName>('records', 'id, title'),
    ])
    people.sort((a, b) => personName(a).localeCompare(personName(b)))
    events.sort((a, b) => b.event_date.localeCompare(a.event_date) || a.title.localeCompare(b.title))
    clients.sort((a, b) => a.name.localeCompare(b.name))
    videos.sort((a, b) => a.title.localeCompare(b.title))
    const latest = { people, events, clients, videos }
    setNames(latest)
    return latest
  }, [])

  const lookups = useMemo<Lookups>(() => {
    const current = names ?? nothing
    const maps: Record<LinkKind, Map<string, string>> = {
      person: new Map(current.people.map((person) => [person.id, personName(person)])),
      event: new Map(current.events.map((event) => [event.id, event.title])),
      client: new Map(current.clients.map((client) => [client.id, client.name])),
      video: new Map(current.videos.map((video) => [video.id, video.title])),
    }
    return { ...current, ready: names !== null, refresh, nameOf: (kind, id) => maps[kind].get(id) }
  }, [names, refresh])

  return <LookupsContext value={lookups}>{children}</LookupsContext>
}

export function useLookups(): Lookups {
  const lookups = useContext(LookupsContext)
  if (!lookups) throw new Error('useLookups needs a LookupsProvider above it')
  return lookups
}
