import { Banknote, CalendarX, Plus } from 'lucide-react'
import { useState, type ComponentProps } from 'react'
import { Link, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import CellValue from '../components/CellValue.tsx'
import EntryLine from '../components/EntryLine.tsx'
import Message from '../components/Message.tsx'
import RowForm from '../components/RowForm.tsx'
import ReportButtons from '../components/ReportButtons.tsx'
import { PrintedReport } from '../components/ReportPaper.tsx'
import Section from '../components/Section.tsx'
import { Button, ErrorBox, Notice, PageHeader, Stat, StatusLabel, Table } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import {
  daysOf,
  feeStatus,
  isVoluntary,
  payTotal,
  spendingList,
  sumOf,
  totalCosts,
  totalSpent,
  unpaidJobs,
  type Spend,
} from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { showChoice, showCount, showDate, showDates, showDay, showMoney, showWeekday } from '../lib/format.ts'
import { eventReport } from '../lib/reportData.ts'
import { canAdd, choiceIcons, fieldOf, findTable, type EntryTable } from '../lib/tables.ts'
import type { Role, Row } from '../lib/types.ts'

const SOURCES = [
  'events',
  'assignments',
  'expenses',
  'purchases',
  'logistics',
  'client_payments',
  'records',
  'video_metrics',
  'event_profit',
] as const

const dayTables = [
  { table: findTable('expenses')!, label: 'Add cost' },
  { table: findTable('assignments')!, label: 'Add job' },
]

const COUNTS = ['views', 'likes', 'comments', 'shares'] as const

interface DayLineProps {
  title: string
  date: string
  items: Spend[]
  money: (amount: number) => string
  /** Left out when nothing can be added here. */
  onAdd?: (table: EntryTable) => void
  role?: Role
}

const counted = (count: number, word: string) => `${showCount(count)} ${word}${count === 1 ? '' : 's'}`

/** One day of an event: what was done and spent, and buttons to add more. */
function DayLine({ title, date, items, money, onAdd, role }: DayLineProps) {
  const jobs = items.filter((item) => item.type === 'Team pay').length
  const costs = items.length - jobs
  const buttons = role && onAdd ? dayTables.filter(({ table }) => canAdd(table, role)) : []
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
      <div className="min-w-0 flex-1">
        <h3 className="font-extrabold">
          {title} <span className="font-semibold text-muted dark:text-blue-200">{date}</span>
        </h3>
        <p className="text-sm text-muted dark:text-blue-200">
          {items.length
            ? [jobs && counted(jobs, 'job'), costs && counted(costs, 'cost')].filter(Boolean).join(' · ')
            : 'Nothing added yet'}
        </p>
      </div>
      <p className="font-extrabold tabular-nums sm:order-last sm:w-36 sm:text-right">{money(totalSpent(items))}</p>
      {buttons.length > 0 && (
        <div className="flex gap-2 max-sm:w-full">
          {buttons.map(({ table, label }) => (
            <Button
              key={label}
              variant="soft"
              icon={<Plus aria-hidden className="size-4" />}
              aria-label={`${label} on ${title}`}
              onClick={() => onAdd!(table)}
              className="min-h-11! px-4! text-sm! max-sm:flex-1"
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </li>
  )
}

export default function EventDetail() {
  const { id } = useParams()
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [adding, setAdding] = useState<{ table: EntryTable; given?: Record<string, string> } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const back = <BackLink to="/entries/events" label="Events" />

  if (!data || !profile) {
    return (
      <>
        {back}
        <Waiting error={error} retry={retry} />
      </>
    )
  }
  const event = data.events.find((row) => row.id === id)
  const profit = data.event_profit.find((row) => row.event_id === id)
  if (!event || !profit) return <Message icon={CalendarX} title="Event not found." text="It may have been deleted." />

  const { lookups } = data
  const member = profile.role === 'member'
  const money = (amount: number) => showMoney(amount, settings)
  const mine = (rows: Row[], date: string) =>
    rows.filter((row) => row.event_id === id).sort((a, b) => String(b[date] ?? '').localeCompare(String(a[date] ?? '')))
  const jobs = mine(data.assignments, 'date_done')
  const videos = mine(data.records, 'delivery_date')
  const payments = mine(data.client_payments, 'paid_on')
  const voluntary = isVoluntary(event)
  const clientName = event.client_id && lookups.nameOf('client', String(event.client_id))
  const days = daysOf(String(event.event_date), event.end_date)
  const spending = spendingList(data).filter((item) => item.eventId === id)
  const fee = feeStatus(event.id, event.fee_charged, payments)
  const paymentTable = findTable('client_payments')!
  const title = String(event.title)
  const report = eventReport(
    data,
    { ...profit, location: event.location as string | null },
    { title },
    { settings, nameOf: lookups.nameOf, madeBy: profile.full_name ?? undefined },
    member,
  )

  /** A list linked to this event, with some of the columns it has on the Entries pages. */
  function linked(
    table: EntryTable,
    heading: string,
    rows: Row[],
    names: string[],
    phone: (row: Row) => ComponentProps<typeof EntryLine>,
    headers: Record<string, string> = {},
  ) {
    const amount = table.fields.find((field) => field.kind === 'money')!
    return (
      <Section title={heading} aside={`${showCount(rows.length)} · ${money(sumOf(rows, (row) => row[amount.name]))}`}>
        {member && <p className="mb-3 text-sm text-muted dark:text-blue-200">Showing only your own entries.</p>}
        {rows.length === 0 ? (
          <p className="text-muted dark:text-blue-200">None linked to this event.</p>
        ) : (
          <Table
            caption={heading}
            rows={rows}
            rowKey={(row) => row.id}
            columns={names.map((name) => {
              const field = fieldOf(table, name)
              return {
                header: headers[name] ?? field.heading ?? field.label,
                numeric: field.kind === 'money' || field.kind === 'decimal',
                cell: (row: Row) => <CellValue field={field} row={row} lookups={lookups} onProblem={setProblem} />,
              }
            })}
            phoneRow={(row) => (
              <div className="py-3.5">
                <EntryLine {...phone(row)} />
              </div>
            )}
          />
        )}
      </Section>
    )
  }

  const personName = (who: Row[string]) => (who ? lookups.nameOf('person', String(who)) : undefined)
  const join = (...parts: unknown[]) => parts.filter(Boolean).join(' · ')
  const icon = (name: string) => {
    const Icon = choiceIcons[name]
    return <Icon />
  }
  const Bag = findTable('purchases')!.icon

  return (
    <>
      <div className="space-y-6 print:hidden">
        <div>
          {back}
          <PageHeader
            title={title}
            subtitle={
              <>
                {clientName && (
                  <>
                    {member ? (
                      clientName
                    ) : (
                      <Link
                        to={`/clients/${event.client_id}`}
                        className="inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300"
                      >
                        {clientName}
                      </Link>
                    )}
                    {' · '}
                  </>
                )}
                {join(
                  showDates(String(event.event_date), event.end_date),
                  days.length > 1 && `${days.length} days`,
                  event.location,
                )}
              </>
            }
          />
          {event.notes && <p className="mt-3 break-words whitespace-pre-wrap">{event.notes}</p>}
        </div>
        <ReportButtons report={report} />
        {problem && <ErrorBox>{problem}</ErrorBox>}
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
          <Stat
            title="Fee charged"
            value={voluntary ? 'Voluntary' : money(fee.fee)}
            hint={
              voluntary
                ? `No fee owed${!member && fee.received > 0 ? `, ${money(fee.received)} received as a gift` : ''}`
                : member
                  ? undefined
                  : `${money(fee.received)} received, ${fee.extra > 0 ? `${money(fee.extra)} too much` : `${money(fee.owed)} still owed`}`
            }
            className={member ? 'col-span-2' : 'max-lg:col-span-2'}
          />
          {!member && (
            <>
              <Stat
                title="Total costs"
                value={money(totalCosts(profit))}
                hint={voluntary ? 'What this voluntary event cost you' : undefined}
                className={`max-lg:col-span-2 ${voluntary ? 'lg:col-span-2' : ''}`}
              />
              <Stat
                tint="red"
                title="Team pay"
                value={money(payTotal(jobs))}
                hint={`${money(payTotal(unpaidJobs(jobs)))} still owed`}
                className="col-span-2 lg:col-span-1"
              />
              {!voluntary && (
                <Stat
                  tint={profit.profit < 0 ? 'red' : 'blue'}
                  title={profit.profit < 0 ? 'Loss' : 'Profit'}
                  value={money(profit.profit)}
                  hint="Fee minus all linked costs"
                  className="order-first col-span-2 lg:order-none lg:col-span-1"
                />
              )}
            </>
          )}
        </div>

        {days.length > 1 && (
          <Section title="Day by day" aside={`${money(totalSpent(spending))} in all`}>
            {member && <p className="mb-3 text-sm text-muted dark:text-blue-200">Showing only your own entries.</p>}
            <ul className="divide-y divide-blue-100 dark:divide-blue-900">
              {days.map((day, index) => (
                <DayLine
                  key={day}
                  title={`Day ${index + 1}`}
                  date={showWeekday(day)}
                  items={spending.filter((item) => item.date === day)}
                  money={money}
                  onAdd={(table) => setAdding({ table, given: { [table.date!]: day } })}
                  role={profile.role}
                />
              ))}
              {spending.some((item) => !days.includes(item.date)) && (
                <DayLine
                  title="Before or after"
                  date="On other dates"
                  items={spending.filter((item) => !days.includes(item.date))}
                  money={money}
                />
              )}
            </ul>
            {notice && <Notice>{notice}</Notice>}
          </Section>
        )}
        {!member && (
          <Section
            title="Client payments"
            aside={
              voluntary
                ? 'No fee owed'
                : fee.extra > 0
                  ? `${money(fee.extra)} too much`
                  : `${money(fee.owed)} still owed`
            }
          >
            {payments.length === 0 ? (
              <p className="text-muted dark:text-blue-200">No payments yet.</p>
            ) : (
              <ul className="divide-y divide-blue-100 dark:divide-blue-900">
                {payments.map((payment) => (
                  <li key={payment.id} className="py-3.5">
                    <EntryLine
                      badge={<Banknote />}
                      tint="blue"
                      title={showDate(String(payment.paid_on))}
                      line={payment.notes}
                      amount={money(Number(payment.amount))}
                    />
                  </li>
                ))}
              </ul>
            )}
            {notice && days.length === 1 && (
              <div className="mt-4">
                <Notice>{notice}</Notice>
              </div>
            )}
            {canAdd(paymentTable, profile.role) && (
              <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
                <Button
                  variant="soft"
                  icon={<Plus aria-hidden className="size-5" />}
                  onClick={() => {
                    setNotice(null)
                    setAdding({ table: paymentTable })
                  }}
                >
                  Add payment
                </Button>
                {payments.length > 0 && (
                  <Link
                    to="/entries/client_payments"
                    className="inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300"
                  >
                    Change or delete a payment
                  </Link>
                )}
              </div>
            )}
          </Section>
        )}
        {linked(
          findTable('assignments')!,
          'Who worked on it',
          jobs,
          ['team_member_id', 'job_role', 'date_done', 'hours_worked', 'pay_amount', 'pay_status', 'task_description'],
          (job) => {
            const name = personName(job.team_member_id) ?? '—'
            return {
              badge: name[0].toUpperCase(),
              tint: 'blue',
              title: name,
              line: join(
                showChoice(String(job.job_role)),
                job.hours_worked && `${showCount(Number(job.hours_worked))} hours`,
                job.task_description,
              ),
              amount: isVoluntary(job) ? undefined : money(Number(job.pay_amount)),
              status: String(job.pay_status),
            }
          },
          {
            date_done: 'Date',
            hours_worked: 'Hours',
            pay_amount: 'Pay',
            pay_status: 'Status',
            task_description: 'Task',
          },
        )}
        <div className="grid items-start gap-5 min-[1500px]:grid-cols-2">
          {linked(
            findTable('expenses')!,
            'Expenses',
            mine(data.expenses, 'date'),
            ['date', 'category', 'amount', 'paid_by', 'notes'],
            (row) => ({
              badge: icon(String(row.category)),
              title: showChoice(String(row.category)),
              line: join(showDay(String(row.date)), personName(row.paid_by), row.notes),
              amount: money(Number(row.amount)),
            }),
          )}
          <div className="min-w-0 space-y-5">
            {linked(
              findTable('purchases')!,
              'Purchases',
              mine(data.purchases, 'purchase_date'),
              ['purchase_date', 'item', 'vendor', 'cost', 'assigned_to'],
              (row) => ({
                badge: <Bag />,
                title: row.item,
                line: join(showDay(String(row.purchase_date)), row.vendor, personName(row.assigned_to)),
                amount: money(Number(row.cost)),
              }),
              { purchase_date: 'Date' },
            )}
            {linked(
              findTable('logistics')!,
              'Logistics',
              mine(data.logistics, 'date'),
              ['date', 'type', 'amount', 'description'],
              (row) => ({
                badge: icon(String(row.type)),
                title: showChoice(String(row.type)),
                line: join(showDay(String(row.date)), row.description),
                amount: money(Number(row.amount)),
              }),
            )}
          </div>
        </div>

        <Section title="Videos and metrics" aside={showCount(videos.length)}>
          {videos.length === 0 ? (
            <p className="text-muted dark:text-blue-200">None linked to this event.</p>
          ) : (
            <div className="grid items-start gap-4 min-[1500px]:grid-cols-2">
              {videos.map((video) => {
                const checks = data.video_metrics
                  .filter((check) => check.record_id === video.id)
                  .sort((a, b) => String(b.date_checked).localeCompare(String(a.date_checked)))
                return (
                  <article
                    key={video.id}
                    className="min-w-0 rounded-3xl border border-blue-100 p-4 dark:border-blue-900"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-extrabold break-words">{video.title}</h3>
                        <p className="text-sm text-muted dark:text-blue-200">
                          {join(
                            video.duration_minutes && `${showCount(Number(video.duration_minutes))} min`,
                            video.delivery_date
                              ? `delivered ${showDate(String(video.delivery_date))}`
                              : 'not delivered yet',
                          )}
                        </p>
                      </div>
                      <StatusLabel status={String(video.status)} />
                    </div>
                    {checks.length === 0 ? (
                      <p className="mt-3 text-sm text-muted dark:text-blue-200">No video metrics yet.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <caption className="sr-only">Video metrics for {video.title}</caption>
                          <thead>
                            <tr className="text-muted dark:text-blue-200">
                              <th scope="col" className="py-2 pr-3">
                                Platform
                              </th>
                              <th scope="col" className="py-2 pr-3">
                                Checked
                              </th>
                              {COUNTS.map((count) => (
                                <th key={count} scope="col" className="py-2 pl-3 text-right">
                                  {showChoice(count)}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {checks.map((check) => (
                              <tr key={check.id} className="border-t border-blue-100 dark:border-blue-900">
                                <td className="pr-3">
                                  {check.video_url ? (
                                    <a
                                      href={String(check.video_url)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300"
                                    >
                                      {check.platform}
                                    </a>
                                  ) : (
                                    <span className="inline-flex min-h-11 items-center">{check.platform}</span>
                                  )}
                                </td>
                                <td className="pr-3 whitespace-nowrap">{showDate(String(check.date_checked))}</td>
                                {COUNTS.map((count) => (
                                  <td key={count} className="pl-3 text-right font-bold tabular-nums">
                                    {showCount(Number(check[count]))}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </Section>
      </div>
      {adding && (
        <RowForm
          table={adding.table}
          row={null}
          given={{ event_id: event.id, ...adding.given }}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null)
            setNotice(`${showChoice(adding.table.one)} added.`)
            retry()
          }}
        />
      )}
      <PrintedReport report={report} />
    </>
  )
}
