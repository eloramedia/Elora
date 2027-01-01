import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import PeriodFields from '../components/PeriodFields.tsx'
import ReportButtons from '../components/ReportButtons.tsx'
import { PrintedReport } from '../components/ReportPaper.tsx'
import { Empty, IconBadge, PageHeader, Stat, StatusLabel, Table } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { ALL_DATES, isVoluntary, payPerPerson, payTotal, sumOf, unpaidJobs, type PersonPay } from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { saveCsv } from '../lib/files.ts'
import { MISSING, showChoice, showCount, showDate, showMoney } from '../lib/format.ts'
import type { Lookups } from '../lib/lookups.tsx'
import { filterJobs, teamPayReport } from '../lib/reportData.ts'
import { canAdd, findTable } from '../lib/tables.ts'
import type { Row } from '../lib/types.ts'

const SOURCES = ['assignments'] as const

const plural = (count: number, word: string) => `${showCount(count)} ${word}${count === 1 ? '' : 's'}`

interface CardProps {
  person: PersonPay
  lookups: Lookups
  money: (amount: number) => string
  startOpen: boolean
}

function PersonCard({ person, lookups, money, startOpen }: CardProps) {
  const [open, setOpen] = useState(startOpen)
  const event = (job: Row) => lookups.nameOf('event', String(job.event_id)) ?? MISSING
  const status = (job: Row) => (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <StatusLabel status={String(job.pay_status)} />
      {job.paid_date && (
        <span className="text-xs text-muted dark:text-blue-200">{showDate(String(job.paid_date))}</span>
      )}
    </span>
  )
  const numbers = [
    { label: 'Earned', amount: person.earned, look: '' },
    { label: 'Paid', amount: person.paid, look: 'text-emerald-700 dark:text-emerald-300' },
    { label: 'Owed', amount: person.owed, look: person.owed > 0 ? 'text-brand-700 dark:text-brand-300' : '' },
  ]
  return (
    <section className="animate-rise rounded-3xl border border-blue-100 dark:border-blue-900">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-3xl p-4 text-left sm:p-5"
        >
          <IconBadge tint="blue" large>
            {person.name[0].toUpperCase()}
          </IconBadge>
          <span className="min-w-0 flex-1">
            <span className="block font-bold break-words">{person.name}</span>
            <span className="block text-sm text-muted dark:text-blue-200">
              {plural(person.jobs.length, 'job')}
              {person.hours > 0 && ` · ${plural(person.hours, 'hour')}`}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            className={`size-5 shrink-0 transition-transform md:order-last ${open ? 'rotate-180' : ''}`}
          />
          <span className="grid w-full gap-x-6 gap-y-1 min-[420px]:grid-cols-3 md:w-auto">
            {numbers.map(({ label, amount, look }) => (
              <span key={label} className="flex justify-between gap-3 min-[420px]:block">
                <span className="text-xs text-muted dark:text-blue-200">{label}</span>
                <span className={`block text-sm font-extrabold tabular-nums ${look}`}>{money(amount)}</span>
              </span>
            ))}
          </span>
        </button>
      </h2>
      {open && (
        <div className="px-4 pb-4 sm:px-5">
          <Table
            caption={`Jobs of ${person.name}`}
            rows={person.jobs}
            rowKey={(job) => job.id}
            columns={[
              {
                header: 'Date',
                cell: (job) => <span className="whitespace-nowrap">{showDate(String(job.date_done))}</span>,
              },
              { header: 'Role', cell: (job) => showChoice(String(job.job_role)) },
              { header: 'Event', cell: event },
              { header: 'Task', cell: (job) => job.task_description || MISSING },
              {
                header: 'Hours',
                numeric: true,
                cell: (job) => (job.hours_worked === null ? MISSING : showCount(Number(job.hours_worked))),
              },
              {
                header: 'Pay',
                numeric: true,
                cell: (job) => (isVoluntary(job) ? MISSING : money(Number(job.pay_amount))),
              },
              { header: 'Status', cell: status },
            ]}
            phoneRow={(job) => (
              <div className="flex items-start justify-between gap-3 border-t border-blue-100 py-3 text-sm dark:border-blue-900">
                <div className="min-w-0">
                  <p className="text-base font-bold break-words">
                    {job.task_description || showChoice(String(job.job_role))}
                  </p>
                  <p className="text-muted dark:text-blue-200">
                    {[
                      showDate(String(job.date_done)),
                      showChoice(String(job.job_role)),
                      job.hours_worked && plural(Number(job.hours_worked), 'hour'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p className="break-words text-muted dark:text-blue-200">{event(job)}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                  {!isVoluntary(job) && (
                    <span className="text-base font-extrabold tabular-nums">{money(Number(job.pay_amount))}</span>
                  )}
                  {status(job)}
                </div>
              </div>
            )}
          />
        </div>
      )}
    </section>
  )
}

export default function TeamPay() {
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [period, setPeriod] = useState(ALL_DATES)
  const member = profile?.role === 'member'
  const header = (
    <PageHeader
      title="Team activity and pay"
      subtitle={member ? 'Your jobs and pay' : 'Who did what, when, and what they are owed'}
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
  const money = (amount: number) => showMoney(amount, settings)
  const filter = { personId: '', payStatus: '', period }
  const jobs = filterJobs(data.assignments, filter)
  const people = payPerPerson(jobs, (id) => lookups.nameOf('person', id) ?? MISSING)
  const earned = payTotal(jobs)
  const owed = payTotal(unpaidJobs(jobs))
  const free = jobs.filter(isVoluntary).length
  const report = teamPayReport(
    data.assignments,
    filter,
    { title: 'Team pay report' },
    { settings, nameOf: lookups.nameOf, madeBy: profile.full_name ?? undefined },
  )

  function exportCsv() {
    saveCsv(
      'elora-team-activity',
      [
        'team_member',
        'date_done',
        'job_role',
        'event',
        'video',
        'task',
        'hours_worked',
        'pay_amount',
        'pay_status',
        'paid_date',
      ],
      people.flatMap((person) =>
        person.jobs.map((job) => [
          person.name,
          job.date_done,
          job.job_role,
          lookups.nameOf('event', String(job.event_id)) ?? null,
          job.record_id ? (lookups.nameOf('video', String(job.record_id)) ?? null) : null,
          job.task_description,
          job.hours_worked,
          job.pay_amount,
          job.pay_status,
          job.paid_date,
        ]),
      ),
    )
  }

  return (
    <>
      <div className="space-y-6 print:hidden">
        {header}
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:max-w-xl">
          <PeriodFields period={period} onChange={setPeriod} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
          <Stat
            title="Jobs"
            value={showCount(jobs.length)}
            hint={free > 0 ? `${showCount(free)} voluntary` : undefined}
          />
          <Stat title="Total earned" value={money(earned)} />
          <Stat tint="blue" title="Paid" value={money(sumOf([earned, -owed], (amount) => amount))} />
          <Stat tint="red" title="Still owed" value={money(owed)} />
        </div>
        <ReportButtons report={report} disabled={jobs.length === 0} onExport={exportCsv}>
          {canAdd(findTable('assignments')!, profile.role) && (
            <Link
              to="/entries/assignments"
              className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-blue-100 px-5 font-bold text-blue-700 transition-colors hover:bg-blue-200 sm:w-auto dark:bg-blue-900 dark:text-blue-100 dark:hover:bg-blue-800"
            >
              Manage assignments
            </Link>
          )}
        </ReportButtons>
        {people.length === 0 ? (
          <Empty>{data.assignments.length === 0 ? 'No jobs yet.' : 'No results for these filters.'}</Empty>
        ) : (
          <div className="space-y-3.5">
            {people.map((person) => (
              <PersonCard key={person.id} person={person} lookups={lookups} money={money} startOpen={member} />
            ))}
          </div>
        )}
      </div>
      <PrintedReport report={report} />
    </>
  )
}
