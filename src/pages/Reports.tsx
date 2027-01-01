import { format, parseISO } from 'date-fns'
import { ReceiptText, SlidersHorizontal, TrendingUp } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import EntryLine from '../components/EntryLine.tsx'
import MonthSwitch from '../components/MonthSwitch.tsx'
import PeriodFields, { MonthField, monthOf } from '../components/PeriodFields.tsx'
import ReportButtons from '../components/ReportButtons.tsx'
import ReportCharts from '../components/ReportCharts.tsx'
import { PrintedReport } from '../components/ReportPaper.tsx'
import Section from '../components/Section.tsx'
import Segments from '../components/Segments.tsx'
import { Button, Empty, Field, Modal, Notice, PageHeader, Select, Stat, StatusLabel, Table } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import {
  isVoluntary,
  isWithin,
  monthPeriod,
  monthsOf,
  periodInWords,
  spendingList,
  type Period,
  type Spend,
} from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { saveCsv } from '../lib/files.ts'
import { MISSING, showChoice, showCount, showDate, showMoney } from '../lib/format.ts'
import {
  jobsReport,
  overviewReport,
  spendingReport,
  videosReport,
  type Report,
  type ReportTable,
} from '../lib/reportData.ts'
import { choiceIcons, fieldOf, findTable } from '../lib/tables.ts'
import type { Row } from '../lib/types.ts'
import { personName } from '../lib/lookups.tsx'

const SOURCES = ['expenses', 'purchases', 'logistics', 'assignments', 'events', 'records', 'video_metrics'] as const
const ADMIN_SOURCES = [...SOURCES, 'client_payments', 'subscriptions', 'event_profit'] as const
const STEP = 50
const COUNTS = ['views', 'likes', 'comments', 'shares'] as const

const choicesOf = (table: string, field: string) => fieldOf(findTable(table)!, field).choices ?? []
const jobRoles = choicesOf('assignments', 'job_role')
const categories = [
  ...new Set([...choicesOf('expenses', 'category'), ...choicesOf('logistics', 'type'), 'purchase', ...jobRoles]),
]
const asOptions = (values: readonly string[], all: string) => [
  { value: '', label: all },
  ...values.map((value) => ({ value, label: showChoice(value) })),
]

type Tab = 'overview' | 'spending' | 'jobs' | 'videos'

interface Filters {
  period: Period
  eventId: string
  clientId: string
  personId: string
  category: string
  jobRole: string
  payStatus: string
  platform: string
}

const startFilters = (): Filters => ({
  period: monthPeriod(format(new Date(), 'yyyy-MM')),
  eventId: '',
  clientId: '',
  personId: '',
  category: '',
  jobRole: '',
  payStatus: '',
  platform: '',
})

const tones = { good: 'text-emerald-700 dark:text-emerald-300', bad: 'text-brand-700 dark:text-brand-300' }

/** A report's table as it stands. It scrolls sideways on phones. */
function PlainTable({ table }: { table: ReportTable }) {
  const side = (at: number) => (table.columns[at].right ? 'text-right tabular-nums whitespace-nowrap' : 'min-w-32')
  const cellLook = 'py-2.5 pr-4 last:pr-0'
  return (
    // Focusable, so that people without a mouse can scroll it.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div tabIndex={0} role="region" aria-label={table.title} className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-blue-200 dark:border-blue-800">
            {table.columns.map((column, at) => (
              <th key={column.header} scope="col" className={`${cellLook} ${side(at)}`}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            // A report never changes the order of its rows.
            // oxlint-disable-next-line react/no-array-index-key
            <tr key={index} className="border-b border-blue-100 dark:border-blue-900">
              {row.map((cell, at) => (
                <td key={table.columns[at].header} className={`${cellLook} ${side(at)}`}>
                  {typeof cell === 'string' ? cell : <strong className={tones[cell.tone]}>{cell.text}</strong>}
                </td>
              ))}
            </tr>
          ))}
          {table.total && (
            <tr className="font-medium">
              {table.total.map((cell, at) => (
                <td key={table.columns[at].header} className={`${cellLook} ${side(at)}`}>
                  {cell}
                </td>
              ))}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

export default function Reports() {
  const { profile, settings } = useAuth()
  // The owner's rule: the overview, charts and downloads here are for admins. Others can look and filter.
  const admin = profile?.role === 'admin'
  const { data, error, retry } = useBooks<(typeof ADMIN_SOURCES)[number]>(admin ? ADMIN_SOURCES : SOURCES)
  const [tab, setTab] = useState<Tab>(admin ? 'overview' : 'spending')
  const [filters, setFilters] = useState(startFilters)
  const [limit, setLimit] = useState(STEP)
  const [open, setOpen] = useState(false)

  const header = (
    <PageHeader
      title="Reports"
      subtitle={admin ? 'Filter a report, see its charts, then download it as a PDF' : undefined}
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
  const set = (change: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...change }))
    setLimit(STEP)
  }
  const money = (amount: number) => showMoney(amount, settings)
  const name = (kind: Parameters<typeof lookups.nameOf>[0], id: unknown) =>
    id ? (lookups.nameOf(kind, String(id)) ?? null) : null
  const shown = (kind: Parameters<typeof lookups.nameOf>[0], id: unknown) => name(kind, id) ?? MISSING

  const { period } = filters
  const month = monthOf(period)
  const clientOf = new Map(data.events.map((event) => [event.id, event.client_id]))
  const eventOf = new Map(data.records.map((video) => [video.id, video.event_id]))

  const matches = (date: unknown, eventId: unknown, personId: unknown, within: Period) =>
    isWithin(date, within) &&
    (!filters.eventId || eventId === filters.eventId) &&
    (!filters.clientId || (Boolean(eventId) && clientOf.get(String(eventId)) === filters.clientId)) &&
    (!filters.personId || personId === filters.personId)

  // What the filters say, for the top of the printed report.
  const inWords = (...extra: (string | null)[]) =>
    [
      periodInWords(period),
      name('event', filters.eventId),
      name('client', filters.clientId),
      name('person', filters.personId),
      ...extra.filter(Boolean).map((value) => showChoice(value!)),
    ]
      .filter(Boolean)
      .join(' · ')
  const context = { settings, nameOf: lookups.nameOf, madeBy: profile.full_name ?? undefined }

  let report: Report
  let count: number
  let exportCsv: (() => void) | undefined
  let table: ReactNode
  let hint: string | undefined

  if (tab === 'overview') {
    report = overviewReport(
      data,
      period,
      [periodInWords(period), name('event', filters.eventId), name('client', filters.clientId)]
        .filter(Boolean)
        .join(' · '),
      (eventId) =>
        (!filters.eventId || eventId === filters.eventId) &&
        (!filters.clientId || (eventId !== null && clientOf.get(eventId) === filters.clientId)),
      context,
    )
    count = report.tables.slice(-2).reduce((total, each) => total + each.rows.length, 0)
    exportCsv = undefined
    table = (
      <div className="space-y-4">
        {report.tables.map((each) => (
          <Section key={each.title} title={each.title}>
            {each.rows.length > 0 ? <PlainTable table={each} /> : <p>{each.empty}</p>}
            {each.note && each.rows.length > 0 && (
              <p className="mt-3 text-sm text-muted dark:text-blue-200">{each.note}</p>
            )}
          </Section>
        ))}
      </div>
    )
  } else if (tab === 'spending') {
    const all = spendingList(data)
    const listIn = (within: Period) =>
      all.filter(
        (item) =>
          matches(item.date, item.eventId, item.personId, within) &&
          (!filters.category || item.category === filters.category) &&
          (!filters.jobRole || (item.type === 'Team pay' && item.category === filters.jobRole)) &&
          (!filters.payStatus || item.payStatus === filters.payStatus),
      )
    const list = listIn(period)
    count = list.length
    report = spendingReport(
      list,
      { period, inWords: inWords(filters.category, filters.jobRole, filters.payStatus), listIn },
      context,
    )
    exportCsv = () =>
      saveCsv(
        'elora-spending-report',
        ['date', 'type', 'category', 'amount', 'event', 'person', 'details', 'pay_status'],
        list.map((item) => [
          item.date,
          item.type,
          item.category,
          item.amount,
          name('event', item.eventId),
          name('person', item.personId),
          item.details,
          item.payStatus,
        ]),
      )
    const icon = (item: Spend) => {
      const Icon =
        choiceIcons[item.category] ??
        (item.type === 'Team pay'
          ? findTable('assignments')!.icon
          : item.type === 'Purchase'
            ? findTable('purchases')!.icon
            : ReceiptText)
      return <Icon />
    }
    table = (
      <Table
        caption="Spending"
        rows={list.slice(0, limit)}
        rowKey={(item) => item.type + item.id}
        columns={[
          { header: 'Date', cell: (item) => <span className="whitespace-nowrap">{showDate(item.date)}</span> },
          { header: 'Type', cell: (item) => <span className="whitespace-nowrap">{item.type}</span> },
          { header: 'Category', cell: (item) => showChoice(item.category) },
          { header: 'Amount', numeric: true, cell: (item) => money(item.amount) },
          { header: 'Event', cell: (item) => shown('event', item.eventId) },
          { header: 'Person', cell: (item) => shown('person', item.personId) },
          { header: 'Details', cell: (item) => item.details || MISSING },
        ]}
        phoneRow={(item) => (
          <div className="py-3.5">
            <EntryLine
              badge={icon(item)}
              title={showChoice(item.category)}
              line={[
                showDate(item.date),
                item.type,
                name('person', item.personId),
                name('event', item.eventId),
                item.details,
              ]
                .filter(Boolean)
                .join(' · ')}
              amount={money(item.amount)}
            />
          </div>
        )}
      />
    )
  } else if (tab === 'jobs') {
    const listIn = (within: Period) =>
      data.assignments.filter(
        (job) =>
          matches(job.date_done, job.event_id, job.team_member_id, within) &&
          (!filters.jobRole || job.job_role === filters.jobRole) &&
          (!filters.payStatus || job.pay_status === filters.payStatus),
      )
    const jobs = listIn(period).sort((a, b) => String(b.date_done).localeCompare(String(a.date_done)))
    count = jobs.length
    report = jobsReport(jobs, { period, inWords: inWords(filters.jobRole, filters.payStatus), listIn }, context)
    exportCsv = () =>
      saveCsv(
        'elora-assignments-report',
        ['date', 'team_member', 'job_role', 'event', 'pay_amount', 'pay_status', 'task'],
        jobs.map((job) => [
          job.date_done,
          name('person', job.team_member_id),
          job.job_role,
          name('event', job.event_id),
          Number(job.pay_amount),
          job.pay_status,
          job.task_description,
        ]),
      )
    table = (
      <Table
        caption="Team jobs and pay"
        rows={jobs.slice(0, limit)}
        rowKey={(job) => job.id}
        columns={[
          {
            header: 'Date',
            cell: (job) => <span className="whitespace-nowrap">{showDate(String(job.date_done))}</span>,
          },
          { header: 'Team member', cell: (job) => shown('person', job.team_member_id) },
          { header: 'Job role', cell: (job) => showChoice(String(job.job_role)) },
          { header: 'Event', cell: (job) => shown('event', job.event_id) },
          { header: 'Pay', numeric: true, cell: (job) => (isVoluntary(job) ? MISSING : money(Number(job.pay_amount))) },
          { header: 'Status', cell: (job) => <StatusLabel status={String(job.pay_status)} /> },
          { header: 'Task', cell: (job) => job.task_description || MISSING },
        ]}
        phoneRow={(job) => {
          const person = shown('person', job.team_member_id)
          return (
            <div className="py-3.5">
              <EntryLine
                badge={person[0].toUpperCase()}
                tint="blue"
                title={person}
                line={[
                  showDate(String(job.date_done)),
                  showChoice(String(job.job_role)),
                  name('event', job.event_id),
                  job.task_description,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                amount={isVoluntary(job) ? undefined : money(Number(job.pay_amount))}
                status={String(job.pay_status)}
              />
            </div>
          )
        }}
      />
    )
  } else {
    hint = 'Newest numbers for each video'
    const checks = data.video_metrics
      .filter(
        (check) =>
          matches(check.date_checked, eventOf.get(String(check.record_id)), check.created_by, period) &&
          (!filters.platform || check.platform === filters.platform),
      )
      .sort((a, b) => String(b.date_checked).localeCompare(String(a.date_checked)))
    count = checks.length
    report = videosReport(checks, inWords(filters.platform), context)
    exportCsv = () =>
      saveCsv(
        'elora-videos-report',
        ['date_checked', 'video', 'platform', 'video_url', 'views', 'likes', 'comments', 'shares'],
        checks.map((check) => [
          check.date_checked,
          name('video', check.record_id),
          check.platform,
          check.video_url,
          ...COUNTS.map((each) => Number(check[each])),
        ]),
      )
    table = (
      <Table
        caption="Video metrics"
        rows={checks.slice(0, limit)}
        rowKey={(check) => check.id}
        columns={[
          {
            header: 'Date checked',
            cell: (check) => <span className="whitespace-nowrap">{showDate(String(check.date_checked))}</span>,
          },
          { header: 'Video', cell: (check) => shown('video', check.record_id) },
          { header: 'Platform', cell: (check) => check.platform },
          ...COUNTS.map((each) => ({
            header: showChoice(each),
            numeric: true,
            cell: (check: Row) => showCount(Number(check[each])),
          })),
        ]}
        phoneRow={(check) => (
          <div className="py-3.5">
            <EntryLine
              badge={<TrendingUp />}
              tint="blue"
              title={shown('video', check.record_id)}
              line={[
                check.platform,
                showDate(String(check.date_checked)),
                ...COUNTS.slice(1).map((each) => `${showCount(Number(check[each]))} ${each}`),
              ].join(' · ')}
              amount={`${showCount(Number(check.views))} views`}
            />
          </div>
        )}
      />
    )
  }

  const nothingYet = SOURCES.every(
    (source) => (source === 'events' && !admin) || source === 'records' || data[source].length === 0,
  )
  const months = monthsOf([
    ...data.events.map((row) => row.event_date),
    ...data.expenses.map((row) => row.date),
    ...data.purchases.map((row) => row.purchase_date),
    ...data.logistics.map((row) => row.date),
    ...data.assignments.map((row) => row.date_done),
    ...data.video_metrics.map((row) => row.date_checked),
  ])
  const pick = (label: string, key: Exclude<keyof Filters, 'period'>, options: { value: string; label: string }[]) => (
    <Field label={label}>
      <Select value={filters[key]} onChange={(value) => set({ [key]: value })} options={options} />
    </Field>
  )
  const fields = (
    <>
      <div className="max-md:col-span-2">
        <MonthField label="Month / year" period={period} months={months} onChange={(next) => set({ period: next })} />
      </div>
      <PeriodFields period={period} onChange={(next) => set({ period: next })} />
      <div className="max-md:col-span-2">
        {pick('Event', 'eventId', [
          { value: '', label: 'All events' },
          ...lookups.events.map((event) => ({ value: event.id, label: event.name })),
        ])}
      </div>
      <div className="max-md:col-span-2">
        {pick('Client', 'clientId', [
          { value: '', label: 'All clients' },
          ...lookups.clients.map((client) => ({ value: client.id, label: client.name })),
        ])}
      </div>
      {tab !== 'overview' && (
        <div className="max-md:col-span-2">
          {pick('Team member', 'personId', [
            { value: '', label: 'All team members' },
            ...lookups.people.map((person) => ({ value: person.id, label: personName(person) })),
          ])}
        </div>
      )}
      {tab === 'spending' && (
        <div className="max-md:col-span-2">{pick('Category', 'category', asOptions(categories, 'All categories'))}</div>
      )}
      {(tab === 'spending' || tab === 'jobs') && (
        <>
          {pick('Job role', 'jobRole', asOptions(jobRoles, 'All roles'))}
          {pick('Pay status', 'payStatus', asOptions(choicesOf('assignments', 'pay_status'), 'All'))}
        </>
      )}
      {tab === 'videos' && (
        <div className="max-md:col-span-2">
          {pick('Platform', 'platform', asOptions(choicesOf('video_metrics', 'platform'), 'All platforms'))}
        </div>
      )}
    </>
  )
  const clear = () => {
    setFilters(startFilters())
    setLimit(STEP)
  }
  const used = [
    filters.eventId,
    filters.clientId,
    ...(tab === 'overview' ? [] : [filters.personId]),
    ...(tab === 'spending' ? [filters.category] : []),
    ...(tab === 'videos' ? [filters.platform] : []),
    ...(tab === 'spending' || tab === 'jobs' ? [filters.jobRole, filters.payStatus] : []),
  ].filter(Boolean).length

  return (
    <>
      <div className="space-y-6 print:hidden">
        {header}
        <Segments
          label="Report"
          value={tab}
          onChange={(next) => {
            setTab(next as Tab)
            setLimit(STEP)
          }}
          options={[
            ...(admin ? [{ value: 'overview', label: 'Overview' }] : []),
            { value: 'spending', label: 'Spending' },
            { value: 'jobs', label: 'Team jobs' },
            { value: 'videos', label: 'Videos' },
          ]}
        />
        {profile.role === 'member' && <Notice info>You're seeing only your own money entries.</Notice>}

        <div className="flex items-center justify-between gap-3 md:hidden">
          {month ? (
            <MonthSwitch
              month={parseISO(`${month}-01`)}
              onChange={(next) => set({ period: monthPeriod(format(next, 'yyyy-MM')) })}
            />
          ) : (
            <p className="min-w-0 font-medium">{periodInWords(period)}</p>
          )}
          <Button
            variant="secondary"
            icon={<SlidersHorizontal aria-hidden className="size-4.5" />}
            onClick={() => setOpen(true)}
            className="px-5!"
          >
            {used ? `Filters (${used})` : 'Filters'}
          </Button>
        </div>
        <div className="hidden rounded-3xl border border-blue-100 p-5 md:block dark:border-blue-900">
          <div className="grid grid-cols-3 gap-4 xl:grid-cols-5">{fields}</div>
          <button
            type="button"
            onClick={clear}
            className="mt-3 min-h-11 font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300"
          >
            Clear filters
          </button>
        </div>

        <div>
          <div
            className={`grid grid-cols-2 gap-2.5 ${report.boxes.length > 5 ? 'lg:grid-cols-3' : 'lg:grid-cols-5'} lg:gap-3.5`}
          >
            {report.boxes.map(({ label, value }, index) => (
              <Stat
                key={label}
                title={label}
                value={value}
                tint={index === 0 ? 'red' : undefined}
                className={index === 0 && report.boxes.length % 2 ? 'col-span-2 lg:col-span-1' : ''}
              />
            ))}
          </div>
          {hint && <p className="mt-2 text-sm text-muted dark:text-blue-200">{hint}</p>}
        </div>
        {admin && <ReportButtons report={report} disabled={count === 0} onExport={exportCsv} />}

        {admin && count > 0 && <ReportCharts charts={report.charts} points={report.points} />}
        {count > 0 ? (
          table
        ) : nothingYet ? (
          <Empty>
            Nothing has been added yet.{' '}
            <Link to="/entries" className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-300">
              Add your first entry
            </Link>
            {admin && ', and its charts and PDF appear here.'}
          </Empty>
        ) : (
          <Empty>No results for these filters. Try another month or fewer filters.</Empty>
        )}
        {count > 0 && tab !== 'overview' && (
          <div className="flex flex-col items-center gap-3">
            <p role="status" className="text-sm font-medium text-muted dark:text-blue-200">
              {count > limit ? `${showCount(limit)} of ${showCount(count)} shown` : `${showCount(count)} shown`}
            </p>
            {count > limit && (
              <Button variant="secondary" onClick={() => setLimit(limit + STEP)}>
                Show more
              </Button>
            )}
          </div>
        )}
      </div>
      {open && (
        <Modal
          title="Filters"
          onClose={() => setOpen(false)}
          footer={(close) => (
            <div className="flex gap-2.5">
              <Button variant="secondary" onClick={clear} className="flex-1 px-3!">
                Clear filters
              </Button>
              <Button onClick={close} className="flex-1 px-3!">
                Show results
              </Button>
            </div>
          )}
        >
          <div className="grid grid-cols-2 gap-x-3 gap-y-5">{fields}</div>
        </Modal>
      )}
      <PrintedReport report={admin ? report : { ...report, charts: undefined, points: undefined }} />
    </>
  )
}
