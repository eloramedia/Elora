import { addMonths, format } from 'date-fns'
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Eye, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import CellValue, { cellText } from '../components/CellValue.tsx'
import RowForm from '../components/RowForm.tsx'
import {
  Button,
  ConfirmDialog,
  Empty,
  ErrorBox,
  IconBadge,
  IconButton,
  Loading,
  Notice,
  PageHeader,
  StatusLabel,
  Table,
} from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { loadAll, monthlySubscriptionCost, sumOf } from '../lib/data.ts'
import { showChoice, showCount, showDate, showDay, showMoney } from '../lib/format.ts'
import { useLookups } from '../lib/lookups.tsx'
import { openReceipt, removeReceipt } from '../lib/receipts.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import {
  canAdd,
  canChange,
  choiceIcons,
  fieldOf,
  findTable,
  namedTables,
  sortRows,
  type EntryTable,
} from '../lib/tables.ts'
import type { Profile, Row } from '../lib/types.ts'
import NotFound from './NotFound.tsx'

const STEP = 100

export default function TablePage() {
  const { table: name } = useParams()
  const { profile } = useAuth()
  const table = findTable(name)
  if (!table || !profile) return <NotFound />
  // A new key starts every list fresh, without the last list's search or month.
  return <EntryList key={table.name} table={table} profile={profile} />
}

function MonthSwitch({ month, onChange }: { month: Date; onChange: (month: Date) => void }) {
  return (
    <div className="flex items-center gap-3">
      <IconButton label="Previous month" onClick={() => onChange(addMonths(month, -1))}>
        <ChevronLeft aria-hidden className="size-5" />
      </IconButton>
      <p aria-live="polite" className="min-w-14 text-left">
        <span className="block text-xs leading-none font-extrabold">{format(month, 'yyyy')}</span>
        <span aria-hidden className="block text-3xl leading-tight font-extrabold tracking-tight">
          {format(month, 'MMM')}
        </span>
        <span className="sr-only">{format(month, 'MMMM')}</span>
      </p>
      <IconButton label="Next month" onClick={() => onChange(addMonths(month, 1))}>
        <ChevronRight aria-hidden className="size-5" />
      </IconButton>
    </div>
  )
}

function Total({ label, amount }: { label: string; amount: string }) {
  return (
    <p className="flex min-h-13 w-full items-center justify-between gap-4 rounded-2xl bg-blue-50 px-5 py-3 text-sm font-semibold md:w-auto md:rounded-full dark:bg-blue-950">
      {label}
      <span className="text-lg font-extrabold tabular-nums">{amount}</span>
    </p>
  )
}

function EntryList({ table, profile }: { table: EntryTable; profile: Profile }) {
  const { settings } = useAuth()
  const lookups = useLookups()
  const { refresh } = lookups
  const { state } = useLocation()
  const navigate = useNavigate()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [month, setMonth] = useState(() => new Date())
  const [limit, setLimit] = useState(STEP)
  const [openId, setOpenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Row | null>(null)
  const [deleting, setDeleting] = useState<Row | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const mayAdd = canAdd(table, profile.role)
  // The red button on phones asks for the form this way, from any page.
  const adding = mayAdd && (state as { add?: boolean } | null)?.add === true

  const load = useCallback(async () => {
    try {
      const [loaded] = await Promise.all([loadAll(table.name), refresh()])
      setRows(loaded)
      setLoadError(null)
    } catch (failure) {
      setLoadError(friendlyError(failure))
    }
  }, [table, refresh])

  useEffect(() => {
    void load()
  }, [load])

  const sorted = useMemo(() => (rows ? sortRows(table, rows) : []), [table, rows])
  const words = useMemo(
    () =>
      new Map(
        sorted.map((row) => [
          row.id,
          table.fields
            // A receipt is a file address, which nobody searches for.
            .filter((field) => field.kind !== 'receipt')
            .flatMap((field) => [cellText(field, row, lookups, settings), row[field.name]])
            .join(' ')
            .toLowerCase(),
        ]),
      ),
    [sorted, table, lookups, settings],
  )

  const wanted = query.trim().toLowerCase()
  const monthKey = format(month, 'yyyy-MM')
  const inThisMonth = monthKey === format(new Date(), 'yyyy-MM')
  const found = sorted.filter((row) => {
    if (wanted) return words.get(row.id)?.includes(wanted)
    if (!table.byMonth) return true
    const date = row[table.date!]
    // Undated rows wait at the end of the current month, so they are never out of reach.
    return date ? String(date).startsWith(monthKey) : inThisMonth
  })
  const visible = found.slice(0, limit)
  const shown =
    visible.length < found.length
      ? `${showCount(visible.length)} of ${showCount(found.length)} shown`
      : `${showCount(found.length)} shown`

  function startAdding() {
    setNotice(null)
    navigate('.', { replace: true, state: { add: true } })
  }

  function stopAdding() {
    navigate('.', { replace: true, state: null })
  }

  function onSaved(saved: Row) {
    setRows((current) => [...(current ?? []).filter((row) => row.id !== saved.id), saved])
    setNotice(`${showChoice(table.one)} ${adding ? 'added' : 'saved'}.`)
    setProblem(null)
    if (adding) setQuery('')
    // Goes to the month of the entry, so the person sees it arrive.
    const date = table.date && saved[table.date]
    if (date) setMonth(new Date(`${String(date).slice(0, 7)}-01T00:00`))
    if (adding) stopAdding()
    setEditing(null)
    if (namedTables.includes(table.name)) void refresh().catch(() => undefined)
  }

  async function onDelete(row: Row) {
    setBusy(true)
    setNotice(null)
    setProblem(null)
    try {
      const { data, error } = await supabase().from(table.name).delete().eq('id', row.id).select('id')
      if (error) throw error
      if (data.length === 0) throw { code: '42501' }
      if (row.receipt_url) void removeReceipt(String(row.receipt_url))
      setRows((current) => (current ?? []).filter((other) => other.id !== row.id))
      setNotice(`${showChoice(table.one)} deleted.`)
      if (namedTables.includes(table.name)) void refresh().catch(() => undefined)
    } catch (failure) {
      setProblem(friendlyError(failure))
    }
    setBusy(false)
    setDeleting(null)
  }

  const columns = table.columns.map((name) => {
    const field = fieldOf(table, name)
    return {
      header: field.heading ?? field.label,
      numeric: field.kind === 'money' || field.kind === 'count',
      cell: (row: Row) => <CellValue field={field} row={row} lookups={lookups} onProblem={setProblem} />,
    }
  })
  if (table.name === 'video_metrics') {
    columns.splice(3, 0, {
      header: 'Link',
      numeric: false,
      cell: (row) => <VideoLink url={row.video_url} />,
    })
  }

  let content: ReactNode
  if (rows && lookups.ready) {
    content = (
      <>
        {found.length === 0 ? (
          <Empty>
            {wanted
              ? 'No matches for your search.'
              : rows.length > 0 && table.byMonth
                ? `No ${table.title.toLowerCase()} in ${format(month, 'MMMM yyyy')}.`
                : `No ${table.title.toLowerCase()} yet.`}
          </Empty>
        ) : (
          <Table
            caption={table.title}
            columns={columns}
            rows={visible}
            rowKey={(row) => row.id}
            actions={
              rows.some((row) => canChange(table, row, profile))
                ? (row) =>
                    canChange(table, row, profile) && (
                      <div className="flex justify-end gap-1.5">
                        <IconButton label="Edit" onClick={() => setEditing(row)}>
                          <Pencil aria-hidden className="size-4.5" />
                        </IconButton>
                        <IconButton
                          label="Delete"
                          onClick={() => setDeleting(row)}
                          className="text-brand-700! dark:text-brand-300!"
                        >
                          <Trash2 aria-hidden className="size-4.5" />
                        </IconButton>
                      </div>
                    )
                : undefined
            }
            phoneRow={(row) => (
              <PhoneRow
                table={table}
                row={row}
                open={openId === row.id}
                withYear={Boolean(wanted) || !table.byMonth}
                onToggle={() => setOpenId(openId === row.id ? null : row.id)}
                onEdit={() => setEditing(row)}
                onDelete={() => setDeleting(row)}
                onProblem={setProblem}
                profile={profile}
              />
            )}
          />
        )}
        {visible.length < found.length && (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => setLimit(limit + STEP)}>
              Show more
            </Button>
          </div>
        )}
      </>
    )
  } else if (!loadError) {
    content = <Loading />
  }

  const activePlans = (rows ?? []).filter((row) => row.status === 'active').length
  const addLabel = `Add ${table.one}`
  const plus = <Plus aria-hidden className="size-5" />

  return (
    <>
      <div className="flex min-h-12 items-center justify-between gap-3 md:hidden">
        <Link
          to="/entries"
          aria-label="All entries"
          className="inline-flex size-11 items-center justify-center rounded-full ring-1 ring-blue-100 ring-inset dark:ring-blue-900"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        {mayAdd && (
          <Button variant="soft" icon={plus} onClick={startAdding} className="px-4! text-sm!">
            {addLabel}
          </Button>
        )}
      </div>
      <div>
        <Link
          to="/entries"
          className="mb-1 hidden min-h-11 items-center gap-2 text-sm font-bold text-blue-700 md:inline-flex dark:text-blue-300"
        >
          <ArrowLeft aria-hidden className="size-4" />
          All entries
        </Link>
        <PageHeader
          title={table.title}
          subtitle={table.description}
          actionsOnComputer
          actions={
            mayAdd && (
              <Button icon={plus} onClick={startAdding}>
                {addLabel}
              </Button>
            )
          }
        />
      </div>

      {notice && <Notice>{notice}</Notice>}
      {problem && <ErrorBox>{problem}</ErrorBox>}
      {loadError && (
        <div className="space-y-4">
          <ErrorBox>{loadError}</ErrorBox>
          <Button
            variant="secondary"
            onClick={() => {
              setLoadError(null)
              void load()
            }}
          >
            Try again
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <div className="relative w-full md:order-last md:ml-auto md:w-80">
          <Search
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-5 my-auto size-5 text-muted dark:text-blue-200"
          />
          <input
            type="search"
            aria-label={`Search ${table.title.toLowerCase()}`}
            placeholder={`Search ${table.title.toLowerCase()}`}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setLimit(STEP)
            }}
            className="h-13 w-full rounded-full border-2 border-transparent bg-blue-50 pr-5 pl-13 text-base font-medium outline-none focus:border-blue-600 focus:bg-white dark:bg-blue-950 dark:focus:border-blue-400 dark:focus:bg-navy-dark"
          />
        </div>
        {wanted && table.byMonth && <p className="text-sm font-bold">All months</p>}
        {!wanted && table.byMonth && (
          <MonthSwitch
            month={month}
            onChange={(next) => {
              setMonth(next)
              setLimit(STEP)
            }}
          />
        )}
        {rows && (
          <p role="status" className="ml-auto text-sm font-bold text-muted md:order-2 md:ml-0 dark:text-blue-200">
            {shown}
          </p>
        )}
        {rows && !wanted && table.total && (
          <Total label={table.total.label} amount={showMoney(sumOf(found, table.total.field), settings)} />
        )}
        {rows && !wanted && table.name === 'subscriptions' && (
          <Total
            label={`${activePlans} active, monthly cost`}
            amount={showMoney(monthlySubscriptionCost(rows), settings)}
          />
        )}
      </div>

      {content}

      {lookups.ready && rows && (adding || editing) && (
        <RowForm
          key={editing?.id ?? 'new'}
          table={table}
          row={adding ? null : editing}
          onClose={() => {
            if (adding) stopAdding()
            setEditing(null)
          }}
          onSaved={onSaved}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete this ${table.one}?`}
          message={['This cannot be undone.', table.deleteNote].filter(Boolean).join(' ')}
          action="Delete"
          busy={busy}
          onConfirm={() => void onDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  )
}

function VideoLink({ url }: { url: Row[string] }) {
  if (!url) return '—'
  return (
    <a
      href={String(url)}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center font-bold text-blue-700 underline-offset-4 hover:underline dark:text-blue-300"
    >
      Open
    </a>
  )
}

interface PhoneRowProps {
  table: EntryTable
  row: Row
  open: boolean
  withYear: boolean
  profile: Profile
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
  onProblem: (message: string | null) => void
}

/** One line per entry on phones. A tap opens the details and the buttons. */
function PhoneRow(props: PhoneRowProps) {
  const { table, row, open, withYear, profile, onToggle, onEdit, onDelete, onProblem } = props
  const { settings } = useAuth()
  const lookups = useLookups()
  const { phone } = table
  const text = (name: string) => cellText(fieldOf(table, name), row, lookups, settings)

  const titleField = fieldOf(table, phone.title)
  const title = text(phone.title) ?? '—'
  const person = titleField.kind === 'person'
  const Icon = (titleField.kind === 'choice' && choiceIcons[String(row[phone.title])]) || table.icon

  const line = phone.lines
    .map((name) => {
      const field = fieldOf(table, name)
      const value = row[name]
      if (field.kind !== 'date' || !value) return text(name)
      const day = withYear ? showDate(String(value)) : showDay(String(value))
      return field.lead ? `${field.lead} ${day}` : day
    })
    .filter(Boolean)
    .join(' · ')

  const amountField = phone.amount ? fieldOf(table, phone.amount) : null
  const amount =
    amountField && text(amountField.name) + (amountField.kind === 'count' ? ` ${amountField.label.toLowerCase()}` : '')
  const mayChange = canChange(table, row, profile)
  const receipt = row.receipt_url && profile.role !== 'viewer' ? String(row.receipt_url) : null
  const link = row.video_url ? String(row.video_url) : null
  const buttonLook = 'min-h-11! flex-1 px-3! text-sm!'

  return (
    <div
      className={
        open
          ? '-mx-1.5 my-2 rounded-3xl border border-blue-200 px-4 pb-4 shadow-soft dark:border-blue-800 dark:bg-blue-950/50'
          : ''
      }
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-16 w-full items-center gap-3 py-3.5 text-left"
      >
        <IconBadge tint={person ? 'blue' : table.tint} large>
          {person ? title[0].toUpperCase() : <Icon />}
        </IconBadge>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-bold break-words">{title}</span>
          <span className="mt-0.5 line-clamp-2 text-sm break-words text-muted dark:text-blue-200">{line}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {amount && <span className="text-[0.9375rem] font-extrabold tabular-nums">{amount}</span>}
          {phone.status && <StatusLabel status={String(row[phone.status])} />}
        </span>
        <ChevronRight
          aria-hidden
          className={`size-4.5 shrink-0 text-muted transition-transform dark:text-blue-200 ${open ? 'rotate-90' : ''}`}
        />
      </button>
      {open && (
        <div className="animate-fade">
          <dl className="space-y-2.5 text-sm">
            {table.columns.map((name) => {
              const field = fieldOf(table, name)
              if (field.kind === 'receipt' && receipt) return null
              return (
                <div key={name} className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted dark:text-blue-200">{field.heading ?? field.label}</dt>
                  <dd className="min-w-0 text-right font-bold tabular-nums">
                    <CellValue field={field} row={row} lookups={lookups} onProblem={onProblem} />
                  </dd>
                </div>
              )
            })}
          </dl>
          {(receipt || link || mayChange) && (
            <div className="mt-4 flex gap-2">
              {receipt && (
                <Button
                  variant="soft"
                  icon={<Eye aria-hidden className="size-4.5" />}
                  className={buttonLook}
                  onClick={async () => onProblem(await openReceipt(receipt))}
                >
                  Receipt
                </Button>
              )}
              {link && (
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-blue-100 px-3 text-sm font-bold text-blue-700 dark:bg-blue-900 dark:text-blue-100"
                >
                  <ExternalLink aria-hidden className="size-4.5" />
                  Open link
                </a>
              )}
              {mayChange && (
                <>
                  <Button
                    variant="secondary"
                    icon={<Pencil aria-hidden className="size-4.5" />}
                    className={buttonLook}
                    onClick={onEdit}
                  >
                    Edit
                  </Button>
                  <IconButton label="Delete" onClick={onDelete} className="text-brand-700! dark:text-brand-300!">
                    <Trash2 aria-hidden className="size-4.5" />
                  </IconButton>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
