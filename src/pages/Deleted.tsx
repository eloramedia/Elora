import { addDays, differenceInCalendarDays, parseISO } from 'date-fns'
import { BookUser, MessageCircle, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { cellText } from '../components/CellValue.tsx'
import EntryLine from '../components/EntryLine.tsx'
import { Button, Card, Empty, ErrorBox, Notice, PageHeader } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { showChoice, showDate } from '../lib/format.ts'
import { loadAll } from '../lib/load.ts'
import { useLookups, type Lookups } from '../lib/lookups.tsx'
import { methodNames, type Method } from '../lib/people.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import { detailsPage, fieldOf, findTable } from '../lib/tables.ts'
import type { Row, Settings } from '../lib/types.ts'

const STEP = 50
const KEPT_DAYS = 30

interface DeletedEntry {
  id: string
  table_name: string
  row_id: string
  data: Row
  deleted_by: string | null
  deleted_at: string
}

interface Loaded {
  entries: DeletedEntry[]
  /** Names of people, which the other lists do not keep. */
  people: Map<string, string>
}

async function loadDeleted(): Promise<Loaded> {
  const entries = await loadAll<DeletedEntry>('deleted_entries', 'id, table_name, row_id, data, deleted_by, deleted_at')
  entries.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
  const people = new Map<string, string>()
  const contacts = entries.filter((entry) => entry.table_name === 'people_contacts')
  if (contacts.length > 0) {
    for (const person of await loadAll<{ id: string; full_name: string }>('people', 'id, full_name'))
      people.set(person.id, person.full_name)
    for (const { table_name, row_id, data } of entries)
      if (table_name === 'people') people.set(row_id, String(data.full_name))
  }
  return { entries, people }
}

/** What an entry was, in the same words as its own list. */
function describe(
  { table_name, data }: DeletedEntry,
  people: Loaded['people'],
  lookups: Lookups,
  money: Settings | null,
) {
  if (table_name === 'people')
    return { title: String(data.full_name), kind: 'Person', icon: <BookUser />, amount: null }
  if (table_name === 'people_contacts') {
    return {
      title: people.get(String(data.person_id)) ?? 'Someone since deleted',
      kind: `${methodNames[data.method as Method]}, contact history`,
      icon: <MessageCircle />,
      amount: null,
    }
  }
  const table = findTable(table_name)
  if (!table) return { title: table_name, kind: '', icon: <Undo2 />, amount: null }
  const text = (name?: string) => (name ? cellText(fieldOf(table, name), data, lookups, money) : null)
  const Icon = table.icon
  const date = table.date && data[table.date]
  return {
    title: text(table.phone.title) ?? showChoice(table.one),
    kind: [showChoice(table.one), date && showDate(String(date))].filter(Boolean).join(', '),
    icon: <Icon />,
    amount: table.phone.amount && fieldOf(table, table.phone.amount).kind === 'money' ? text(table.phone.amount) : null,
  }
}

export default function Deleted() {
  const { profile, settings } = useAuth()
  const lookups = useLookups()
  const { refresh, nameOf } = lookups
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [limit, setLimit] = useState(STEP)
  const [back, setBack] = useState<{ text: string; to: string } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [next] = await Promise.all([loadDeleted(), refresh()])
      setLoaded(next)
    } catch (failure) {
      setError(friendlyError(failure))
    }
  }, [refresh])
  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  async function restore(entry: DeletedEntry, title: string) {
    setBusy(entry.id)
    setBack(null)
    setProblem(null)
    const { error: failure } = await supabase().rpc('restore_deleted', { entry: entry.id })
    if (failure) setProblem(friendlyError(failure))
    else {
      const table = findTable(entry.table_name)
      setBack({
        text: `${title} is back.`,
        to: table
          ? ((profile && detailsPage(table, entry.data, profile.role)) ?? `/entries/${table.name}`)
          : `/people/${entry.table_name === 'people' ? entry.row_id : entry.data.person_id}`,
      })
      await load()
    }
    setBusy(null)
  }

  const header = (
    <PageHeader
      title="Recently deleted"
      subtitle={`Bring something back within ${KEPT_DAYS} days. After that it is gone for good.`}
    />
  )
  if (!loaded) {
    return (
      <>
        {header}
        <Waiting error={error} retry={() => void load()} />
      </>
    )
  }
  const { entries, people } = loaded
  return (
    <>
      {header}
      {back && (
        <Notice>
          {back.text}{' '}
          <Link to={back.to} className="tap relative font-medium underline underline-offset-4">
            See it
          </Link>
        </Notice>
      )}
      {(problem ?? error) && <ErrorBox>{problem ?? error}</ErrorBox>}
      {entries.length === 0 ? (
        <Empty>Nothing here. When you delete something, it waits here for {KEPT_DAYS} days.</Empty>
      ) : (
        <Card>
          <ul className="divide-y divide-blue-100 dark:divide-blue-900">
            {entries.slice(0, limit).map((entry) => {
              const { title, kind, icon, amount } = describe(entry, people, lookups, settings)
              const left = differenceInCalendarDays(addDays(parseISO(entry.deleted_at), KEPT_DAYS), new Date())
              const who = entry.deleted_by && nameOf('person', entry.deleted_by)
              return (
                <li key={entry.id} className="py-4 first:pt-0 last:pb-0 sm:flex sm:items-center sm:gap-4">
                  <div className="min-w-0 flex-1">
                    <EntryLine badge={icon} tint="blue" title={title} line={kind} amount={amount} />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3 sm:mt-0 sm:w-80">
                    <p className="text-sm text-muted dark:text-blue-200">
                      Deleted {showDate(entry.deleted_at)}
                      {who && ` by ${who}`}
                      <span className="block">
                        {left <= 0 ? 'Last day' : left === 1 ? '1 day left' : `${left} days left`}
                      </span>
                    </p>
                    <Button
                      variant="soft"
                      busy={busy === entry.id}
                      disabled={busy !== null}
                      icon={<Undo2 aria-hidden className="size-4.5" />}
                      onClick={() => void restore(entry, title)}
                      className="shrink-0"
                    >
                      Bring back
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      {entries.length > limit && (
        <Button variant="secondary" onClick={() => setLimit(limit + STEP)}>
          Show more
        </Button>
      )}
    </>
  )
}
