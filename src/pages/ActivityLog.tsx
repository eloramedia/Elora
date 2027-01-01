import { endOfDay, format, parseISO, startOfDay } from 'date-fns'
import { useEffect, useState } from 'react'
import BackLink from '../components/BackLink.tsx'
import { cellText } from '../components/CellValue.tsx'
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  StatusLabel,
  Table,
} from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { MISSING } from '../lib/format.ts'
import { personName, useLookups, type Lookups } from '../lib/lookups.tsx'
import { friendlyError, supabase } from '../lib/supabase.ts'
import { tables, type Field as FieldInfo } from '../lib/tables.ts'
import type { Row, Settings } from '../lib/types.ts'

const PAGE = 50
const FIRST_FIELDS = 5

type Value = string | number | boolean | null

interface LogRow {
  id: number
  user_id: string | null
  action: 'created' | 'updated' | 'deleted' | 'restored'
  table_name: string
  changed_fields: Record<string, unknown> | null
  created_at: string
}

interface Section {
  title: string
  fields: Pick<FieldInfo, 'name' | 'label' | 'kind' | 'unit'>[]
}

const sections: Record<string, Section> = {
  ...Object.fromEntries(tables.map(({ name, title, fields }) => [name, { title, fields }])),
  profiles: {
    title: 'Users',
    fields: [
      { name: 'full_name', label: 'Name', kind: 'text' },
      { name: 'email', label: 'Email', kind: 'text' },
      { name: 'role', label: 'Role', kind: 'choice' },
      { name: 'active', label: 'Access', kind: 'text' },
    ],
  },
  report_recipients: {
    title: 'Weekly report',
    fields: [{ name: 'user_id', label: 'Receives the report', kind: 'person' }],
  },
  shared_charts: {
    title: 'Charts link',
    fields: [
      { name: 'show_amounts', label: 'Amounts shown', kind: 'text' },
      { name: 'link', label: 'Link', kind: 'text' },
    ],
  },
  super_admins: { title: 'Super admins', fields: [{ name: 'user_id', label: 'Super admin', kind: 'person' }] },
  people: {
    title: 'People',
    fields: [
      { name: 'count', label: 'Added', kind: 'text' },
      { name: 'what', label: 'Changed', kind: 'text' },
    ],
  },
  people_access: { title: 'Access to people', fields: [{ name: 'user_id', label: 'May open People', kind: 'person' }] },
  people_sheet_link: { title: 'People sheet', fields: [{ name: 'link', label: 'Key', kind: 'text' }] },
  sheet_link: { title: 'Google Sheet', fields: [{ name: 'link', label: 'Key', kind: 'text' }] },
  backup: { title: 'Full backup', fields: [] },
  settings: {
    title: 'Settings',
    fields: [
      { name: 'currency_code', label: 'Currency', kind: 'text' },
      { name: 'currency_symbol', label: 'Symbol', kind: 'text' },
      { name: 'locale', label: 'Number style', kind: 'text' },
    ],
  },
}

function inWords(field: Section['fields'][number], value: Value, lookups: Lookups, settings: Settings | null): string {
  if (value === null || value === '') return MISSING
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (field.kind === 'receipt') return 'Receipt added'
  const row = { [field.name]: value } as Row
  return cellText(field, row, lookups, settings) ?? 'Something since deleted'
}

function Details({ entry, lookups }: { entry: LogRow; lookups: Lookups }) {
  const { settings } = useAuth()
  const changed = entry.changed_fields ?? {}
  const fields = (sections[entry.table_name]?.fields ?? []).filter((field) => field.name in changed)
  if (entry.action !== 'updated') {
    const filled = fields.filter(({ name }) => changed[name] !== null && changed[name] !== '')
    return filled
      .slice(0, FIRST_FIELDS)
      .map((field) => inWords(field, changed[field.name] as Value, lookups, settings))
      .join(', ')
  }
  return (
    <ul className="space-y-1">
      {fields.map((field) => {
        const { old, new: now } = changed[field.name] as { old: Value; new: Value }
        return (
          <li key={field.name} className="break-words">
            {field.label}:{' '}
            {field.name !== 'what' && (
              <s className="text-muted dark:text-blue-200">{inWords(field, old, lookups, settings)}</s>
            )}{' '}
            <strong>{inWords(field, now, lookups, settings)}</strong>
          </li>
        )
      })}
    </ul>
  )
}

interface Filters {
  person: string
  section: string
  from: string
  to: string
}

async function loadPage({ person, section, from, to }: Filters, page: number): Promise<LogRow[]> {
  let query = supabase().from('activity_log').select('*')
  if (person) query = query.eq('user_id', person)
  if (section) query = query.eq('table_name', section)
  // Whole days in the person's own time zone.
  if (from) query = query.gte('created_at', startOfDay(parseISO(from)).toISOString())
  if (to) query = query.lte('created_at', endOfDay(parseISO(to)).toISOString())
  // One extra row tells whether there is an older page.
  const { data, error } = await query.order('id', { ascending: false }).range(page * PAGE, page * PAGE + PAGE)
  if (error) throw error
  return data as LogRow[]
}

export default function ActivityLog() {
  const lookups = useLookups()
  const { refresh } = lookups
  const [filters, setFilters] = useState<Filters>({ person: '', section: '', from: '', to: '' })
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [rows, setRows] = useState<LogRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    Promise.all([loadPage(filters, page), refresh()])
      .then(([loaded]) => {
        if (!current) return
        setRows(loaded)
        setError(null)
      })
      .catch((problem: unknown) => {
        if (current) setError(friendlyError(problem))
      })
    return () => {
      current = false
    }
  }, [filters, page, attempt, refresh])

  function change(next: Partial<Filters>) {
    setFilters({ ...filters, ...next })
    setPage(0)
  }

  const all = { value: '', label: 'All' }
  const who = (entry: LogRow) => (entry.user_id && lookups.nameOf('person', entry.user_id)) || 'System'
  const when = (entry: LogRow) => format(parseISO(entry.created_at), 'd MMM yyyy, h:mm a')
  const section = (entry: LogRow) => sections[entry.table_name]?.title ?? entry.table_name

  return (
    <>
      <div>
        <BackLink to="/admin" label="Admin" />
        <PageHeader title="Activity log" subtitle="Who added, changed or deleted what, and when" />
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4">
        <Field label="Team member">
          <Select
            value={filters.person}
            onChange={(person) => change({ person })}
            options={[all, ...lookups.people.map((person) => ({ value: person.id, label: personName(person) }))]}
          />
        </Field>
        <Field label="Section">
          <Select
            value={filters.section}
            onChange={(name) => change({ section: name })}
            options={[all, ...Object.entries(sections).map(([name, { title }]) => ({ value: name, label: title }))]}
          />
        </Field>
        <Field label="From">
          <Input
            type="date"
            max={filters.to || undefined}
            value={filters.from}
            onChange={(event) => change({ from: event.target.value })}
          />
        </Field>
        <Field label="To">
          <Input
            type="date"
            min={filters.from || undefined}
            value={filters.to}
            onChange={(event) => change({ to: event.target.value })}
          />
        </Field>
      </div>
      {error && (
        <div className="space-y-4">
          <ErrorBox>{error}</ErrorBox>
          <Button variant="secondary" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </Button>
        </div>
      )}
      {!rows && !error && <Loading />}
      {rows && lookups.ready && (
        <>
          {rows.length === 0 ? (
            <Empty>Nothing in the log for this choice.</Empty>
          ) : (
            <Table
              caption="Activity log"
              rows={rows.slice(0, PAGE)}
              rowKey={(entry) => entry.id}
              columns={[
                { header: 'When', cell: (entry) => <span className="whitespace-nowrap">{when(entry)}</span> },
                { header: 'Who', cell: who },
                { header: 'Action', cell: (entry) => <StatusLabel status={entry.action} /> },
                { header: 'Section', cell: section },
                { header: 'Details', cell: (entry) => <Details entry={entry} lookups={lookups} /> },
              ]}
              phoneRow={(entry) => (
                <div className="space-y-1.5 py-4 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-base font-medium break-words">{who(entry)}</p>
                    <StatusLabel status={entry.action} />
                  </div>
                  <p className="font-medium text-muted dark:text-blue-200">{section(entry)}</p>
                  <div className="break-words">
                    <Details entry={entry} lookups={lookups} />
                  </div>
                  <p className="text-muted dark:text-blue-200">{when(entry)}</p>
                </div>
              )}
            />
          )}
          {(page > 0 || rows.length > PAGE) && (
            <div className="flex gap-3">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>
                Newer
              </Button>
              <Button variant="secondary" disabled={rows.length <= PAGE} onClick={() => setPage(page + 1)}>
                Older
              </Button>
            </div>
          )}
        </>
      )}
    </>
  )
}
