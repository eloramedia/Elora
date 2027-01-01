import { format, parseISO } from 'date-fns'
import { Building2, CalendarDays, Clapperboard, Users, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import PeriodFields, { isBackwards, MonthField, monthOf } from '../components/PeriodFields.tsx'
import ReportButtons from '../components/ReportButtons.tsx'
import { PrintedReport, ReportPaper } from '../components/ReportPaper.tsx'
import { Empty, Field, IconBadge, Input, PageHeader, Select, TextArea } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { monthPeriod, monthsOf } from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { showDates } from '../lib/format.ts'
import { personName } from '../lib/lookups.tsx'
import { clientReport, eventReport, summaryReport, teamPayReport, type Report } from '../lib/reportData.ts'

const SOURCES = [
  'expenses',
  'purchases',
  'logistics',
  'client_payments',
  'assignments',
  'subscriptions',
  'events',
  'records',
  'video_metrics',
  'event_profit',
] as const
const TITLE_MAX = 120

type Kind = 'monthly' | 'event' | 'client' | 'team'

const kinds: { kind: Kind; title: string; help: string; icon: LucideIcon }[] = [
  { kind: 'monthly', title: 'Monthly summary', help: 'Money in, money out and events', icon: CalendarDays },
  { kind: 'event', title: 'Single event', help: 'Costs, team and profit for one event', icon: Clapperboard },
  { kind: 'client', title: 'Client', help: 'Safe to send: no costs or profit', icon: Building2 },
  { kind: 'team', title: 'Team pay', help: 'Who did what, paid and still owed', icon: Users },
]

/** Kept apart for each kind of report, so private notes can never slip into a client report. */
interface Words {
  /** Empty until the person types their own title. */
  title: string | null
  notes: string
}
const noWords: Words = { title: null, notes: '' }

export default function CreateReport() {
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const groupName = useId()
  const [kind, setKind] = useState<Kind>('monthly')
  const [period, setPeriod] = useState(() => monthPeriod(format(new Date(), 'yyyy-MM')))
  const [eventId, setEventId] = useState('')
  const [clientId, setClientId] = useState('')
  const [personId, setPersonId] = useState('')
  const [payStatus, setPayStatus] = useState('')
  const [words, setWords] = useState<Partial<Record<Kind, Words>>>({})

  const header = (
    <PageHeader
      title="Create report"
      subtitle="Choose a report, check the preview, then print it or send it as a PDF"
    />
  )
  if (!data || !profile) {
    return (
      <>
        {header}
        <Waiting error={error} retry={retry} />
      </>
    )
  }

  const { lookups } = data
  const month = monthOf(period)
  const event = data.events.find((row) => row.id === eventId)
  const profit = data.event_profit.find((row) => row.event_id === eventId)
  const clientName = lookups.nameOf('client', clientId)

  const autoTitle = {
    monthly: month ? `${format(parseISO(`${month}-01`), 'MMMM yyyy')} summary` : 'Summary',
    event: event ? String(event.title) : '',
    client: clientName ? `Report for ${clientName}` : '',
    team: 'Team pay report',
  }[kind]
  const { title, notes } = words[kind] ?? noWords
  const write = (change: Partial<Words>) =>
    setWords((current) => ({ ...current, [kind]: { ...noWords, ...current[kind], ...change } }))

  const text = { title: title?.trim() || autoTitle, notes }
  const context = { settings, nameOf: lookups.nameOf, madeBy: profile.full_name ?? undefined }
  let report: Report | null = null
  if (kind === 'event') {
    if (event && profit) {
      report = eventReport(data, { ...profit, location: event.location as string | null }, text, context)
    }
  } else if (isBackwards(period)) report = null
  else if (kind === 'monthly') report = summaryReport(data, period, text, context)
  else if (kind === 'team') report = teamPayReport(data.assignments, { personId, payStatus, period }, text, context)
  else if (clientName) report = clientReport(data, clientId, period, text, context)

  const months = monthsOf([
    ...data.events.map((row) => row.event_date),
    ...data.expenses.map((row) => row.date),
    ...data.purchases.map((row) => row.purchase_date),
    ...data.logistics.map((row) => row.date),
    ...data.assignments.map((row) => row.date_done),
  ])

  return (
    <>
      <div className="space-y-6 print:hidden">
        {header}
        {profile.role === 'admin' && (
          <p>
            Want to filter by category, event or person?{' '}
            <Link
              to="/reports"
              className="inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300"
            >
              Open filtered reports
            </Link>
          </p>
        )}
        <div role="radiogroup" aria-label="Report" className="grid gap-2.5 sm:grid-cols-2 lg:gap-3.5">
          {kinds.map(({ kind: value, title: name, help, icon: Icon }) => (
            <label
              key={value}
              className="relative flex min-h-17 cursor-pointer items-center gap-3 rounded-3xl p-3.5 ring-1 ring-blue-200 transition-colors ring-inset has-checked:bg-blue-50 has-checked:ring-2 has-checked:ring-blue-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:ring-blue-800 dark:has-checked:bg-blue-950 dark:has-checked:ring-blue-400 dark:has-focus-visible:outline-blue-400"
            >
              <input
                type="radio"
                name={groupName}
                checked={kind === value}
                onChange={() => setKind(value)}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
              <IconBadge tint="blue" large>
                <Icon />
              </IconBadge>
              <span className="min-w-0">
                <span className="block font-bold">{name}</span>
                <span className="block text-sm text-muted dark:text-blue-200">{help}</span>
              </span>
            </label>
          ))}
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-x-3 gap-y-5">
              {kind === 'event' && (
                <div className="col-span-2">
                  <Field label="Event">
                    <Select
                      value={eventId}
                      onChange={setEventId}
                      placeholder="Choose an event"
                      options={lookups.events.map((each) => ({
                        value: each.id,
                        label: `${each.name}, ${showDates(each.event_date, each.end_date)}`,
                      }))}
                    />
                  </Field>
                </div>
              )}
              {kind === 'client' && (
                <div className="col-span-2">
                  <Field label="Client">
                    <Select
                      value={clientId}
                      onChange={setClientId}
                      placeholder="Choose a client"
                      options={lookups.clients.map((each) => ({ value: each.id, label: each.name }))}
                    />
                  </Field>
                </div>
              )}
              {kind === 'team' && (
                <>
                  <Field label="Team member">
                    <Select
                      value={personId}
                      onChange={setPersonId}
                      options={[
                        { value: '', label: 'Everyone' },
                        ...lookups.people.map((person) => ({ value: person.id, label: personName(person) })),
                      ]}
                    />
                  </Field>
                  <Field label="Pay status">
                    <Select
                      value={payStatus}
                      onChange={setPayStatus}
                      options={[
                        { value: '', label: 'All' },
                        { value: 'paid', label: 'Paid' },
                        { value: 'unpaid', label: 'Unpaid' },
                        { value: 'voluntary', label: 'Voluntary' },
                      ]}
                    />
                  </Field>
                </>
              )}
              {kind !== 'event' && (
                <>
                  <div className="col-span-2">
                    <MonthField label="Month" period={period} months={months} onChange={setPeriod} />
                  </div>
                  <PeriodFields period={period} onChange={setPeriod} />
                </>
              )}
            </div>
            <Field label="Title">
              <Input
                maxLength={TITLE_MAX}
                value={title ?? autoTitle}
                placeholder={autoTitle}
                onChange={(change) => write({ title: change.target.value })}
              />
            </Field>
            <Field label="Notes" optional>
              <TextArea
                value={notes}
                placeholder="Prints at the top of the report"
                onChange={(change) => write({ notes: change.target.value })}
              />
            </Field>
            {report && <ReportButtons report={report} share />}
          </div>
          {report ? (
            <section aria-label="Preview" className="min-w-0 rounded-3xl bg-blue-50 p-3 sm:p-5 dark:bg-blue-950">
              <h2 className="mb-3 px-1 text-lg font-extrabold">Preview</h2>
              <div className="shadow-soft">
                <ReportPaper report={report} />
              </div>
            </section>
          ) : (
            <Empty>
              {kind === 'event'
                ? 'Choose an event to see the report.'
                : kind === 'client' && !clientName
                  ? 'Choose a client to see the report.'
                  : 'Fix the dates to see the report.'}
            </Empty>
          )}
        </div>
      </div>
      {report && <PrintedReport report={report} />}
    </>
  )
}
