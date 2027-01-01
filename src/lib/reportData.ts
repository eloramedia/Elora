// Works out every report. The preview, the printed page and the PDF are all made from what
// these functions give back, so the numbers always agree. Nothing here touches the browser,
// because the weekly email is made from the same code on Supabase's server.
import { format } from 'date-fns'
import {
  activePlans,
  isWithin,
  lastWeek,
  monthlyCost,
  monthlySubscriptionCost,
  newestChecks,
  payPerPerson,
  payTotal,
  periodInWords,
  spendingList,
  sumOf,
  totalCosts,
  totalSpent,
  unpaidJobs,
  type EventProfit,
  type Period,
  type Spend,
  type SpendingRows,
} from './calc.ts'
import { MISSING, showChoice, showCount, showDate, showMoney } from './format.ts'
import type { Row, Settings } from './types.ts'

export type Cell = string | { text: string; tone: 'good' | 'bad' }

export interface ReportTable {
  title: string
  columns: { header: string; right?: boolean }[]
  rows: Cell[][]
  /** One cell per column. Left out when there is nothing to add up. */
  total?: string[]
  note?: string
  /** Shown instead of an empty table. */
  empty: string
}

export interface Report {
  title: string
  period: string
  /** The name of the PDF, when the title alone would say too little. */
  fileName?: string
  /** Left out of reports that go to clients. */
  madeBy?: string
  boxes: { label: string; value: string }[]
  notes?: string
  tables: ReportTable[]
}

export interface ReportContext {
  settings: Settings | null
  nameOf: (kind: 'person' | 'event' | 'client' | 'video', id: string) => string | undefined
  /** The person making the report. */
  madeBy?: string
}

export interface ReportText {
  title: string
  notes?: string
}

/** Columns that stay on one line: amounts, counts and dates. */
export const staysOnOneLine = ({ header, right }: ReportTable['columns'][number]) =>
  right || ['Date', 'Checked', 'Delivered', 'Renews'].includes(header)

const day = (value: unknown) => (value ? showDate(String(value)) : MISSING)
const words = (value: unknown) => (value ? String(value) : MISSING)
const choice = (value: unknown) => (value ? showChoice(String(value)) : MISSING)
const newestFirst = (field: string) => (a: Row, b: Row) => String(b[field] ?? '').localeCompare(String(a[field] ?? ''))

function helpers({ settings, nameOf }: ReportContext) {
  const money = (amount: number) => showMoney(amount, settings)
  return {
    money,
    profit: (amount: number): Cell => ({ text: money(amount), tone: amount < 0 ? 'bad' : 'good' }),
    name: (kind: Parameters<typeof nameOf>[0], id: unknown) => (id ? (nameOf(kind, String(id)) ?? MISSING) : MISSING),
  }
}

/* ---------- Tables used by more than one report ---------- */

function videoTable(videos: Row[]): ReportTable {
  return {
    title: 'Videos',
    columns: [{ header: 'Video' }, { header: 'Status' }, { header: 'Delivered' }],
    rows: videos.map((video) => [words(video.title), choice(video.status), day(video.delivery_date)]),
    empty: 'No videos.',
  }
}

const COUNTS = ['views', 'likes', 'comments', 'shares'] as const

function checksTable(title: string, checks: Row[], counted: Row[], context: ReportContext): ReportTable {
  const { name } = helpers(context)
  return {
    title,
    columns: [
      { header: 'Video' },
      { header: 'Platform' },
      { header: 'Checked' },
      ...COUNTS.map((count) => ({ header: showChoice(count), right: true })),
    ],
    rows: checks.map((check) => [
      name('video', check.record_id),
      words(check.platform),
      day(check.date_checked),
      ...COUNTS.map((count) => showCount(Number(check[count]))),
    ]),
    total: ['Total', '', '', ...COUNTS.map((count) => showCount(sumOf(counted, (check) => check[count])))],
    empty: 'No video metrics.',
  }
}

/* ---------- Monthly summary, also the weekly report ---------- */

export interface SummaryRows extends SpendingRows {
  subscriptions: Row[]
  event_profit: EventProfit[]
}

export function summaryReport(data: SummaryRows, period: Period, text: ReportText, context: ReportContext): Report {
  const { money, profit } = helpers(context)
  const spending = spendingList(data).filter((item) => isWithin(item.date, period))
  const events = data.event_profit
    .filter((event) => isWithin(event.event_date, period))
    .sort((a, b) => b.event_date.localeCompare(a.event_date))
  const jobs = data.assignments.filter((job) => isWithin(job.date_done, period))
  const plans = activePlans(data.subscriptions).sort((a, b) => monthlyCost(b) - monthlyCost(a))

  const groups = new Map<string, Spend[]>()
  for (const item of spending) {
    const key = `${item.type}|${item.category}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const grouped = [...groups.values()].sort((a, b) => totalSpent(b) - totalSpent(a))

  const fees = sumOf(events, (event) => event.fee_charged)
  const spent = totalSpent(spending)
  return {
    ...text,
    period: periodInWords(period),
    madeBy: context.madeBy,
    boxes: [
      { label: 'Fees charged', value: money(fees) },
      { label: 'Total spent', value: money(spent) },
      { label: 'Fees minus spending', value: money(sumOf([fees, -spent], (amount) => amount)) },
      { label: 'Team pay still owed', value: money(payTotal(unpaidJobs(jobs))) },
    ],
    tables: [
      {
        title: 'Where the money went',
        columns: [
          { header: 'Type' },
          { header: 'Category' },
          { header: 'Entries', right: true },
          { header: 'Amount', right: true },
        ],
        rows: grouped.map((items) => [
          items[0].type,
          showChoice(items[0].category),
          showCount(items.length),
          money(totalSpent(items)),
        ]),
        total: ['Total', '', showCount(spending.length), money(spent)],
        empty: 'No spending in this period.',
      },
      {
        title: 'Events in this period',
        columns: [
          { header: 'Date' },
          { header: 'Event' },
          { header: 'Client' },
          { header: 'Fee', right: true },
          { header: 'Costs', right: true },
          { header: 'Profit', right: true },
        ],
        rows: events.map((event) => [
          day(event.event_date),
          event.title,
          words(event.client_name),
          money(event.fee_charged),
          money(totalCosts(event)),
          profit(event.profit),
        ]),
        total: [
          'Total',
          '',
          '',
          money(fees),
          money(sumOf(events, totalCosts)),
          money(sumOf(events, (event) => event.profit)),
        ],
        note: 'Costs are everything linked to the event, even if it was paid in another month.',
        empty: 'No events in this period.',
      },
      {
        title: 'Active subscriptions today',
        columns: [
          { header: 'Tool' },
          { header: 'Plan' },
          { header: 'Renews' },
          { header: 'Cost per month', right: true },
        ],
        rows: plans.map((plan) => [
          words(plan.tool_name),
          words(plan.plan),
          day(plan.renewal_date),
          money(monthlyCost(plan)),
        ]),
        total: ['Total', '', '', money(monthlySubscriptionCost(plans))],
        note: 'Not included in the totals above. Yearly plans are divided by 12.',
        empty: 'No active subscriptions.',
      },
    ],
  }
}

/** The report that goes out by email: the last full week, Monday to Sunday. */
export function weeklyReport(data: SummaryRows, day: Date, context: ReportContext): Report {
  const period = lastWeek(day)
  const report = summaryReport(data, period, { title: 'Weekly report' }, context)
  return { ...report, fileName: `Weekly report, ${report.period}` }
}

/* ---------- One event ---------- */

export interface EventRows extends SpendingRows {
  records: Row[]
}

export function eventReport(
  data: EventRows,
  event: EventProfit & { location: string | null },
  text: ReportText,
  context: ReportContext,
  /** Members see the fee and their own entries, never the totals. */
  limited = false,
): Report {
  const { money, name } = helpers(context)
  const mine = (row: Row) => row.event_id === event.event_id
  const jobs = data.assignments.filter(mine).sort(newestFirst('date_done'))
  const costs = spendingList({ ...data, assignments: [] })
    .filter((item) => item.eventId === event.event_id)
    .reverse()
  const ownNote = limited ? 'Showing only your own entries.' : undefined
  return {
    ...text,
    period: [day(event.event_date), event.client_name, event.location].filter(Boolean).join(' · '),
    madeBy: context.madeBy,
    boxes: [
      { label: 'Fee charged', value: money(event.fee_charged) },
      ...(limited
        ? []
        : [
            { label: 'Total costs', value: money(totalCosts(event)) },
            { label: 'Profit', value: money(event.profit) },
            { label: 'Team pay still owed', value: money(payTotal(unpaidJobs(jobs))) },
          ]),
    ],
    tables: [
      {
        title: 'Who worked on it',
        columns: [
          { header: 'Team member' },
          { header: 'Job' },
          { header: 'Date' },
          { header: 'Status' },
          { header: 'Pay', right: true },
        ],
        rows: jobs.map((job) => [
          name('person', job.team_member_id),
          choice(job.job_role),
          day(job.date_done),
          choice(job.pay_status),
          money(Number(job.pay_amount)),
        ]),
        total: ['Total', '', '', '', money(payTotal(jobs))],
        note: ownNote,
        empty: 'None linked to this event.',
      },
      {
        title: 'Other costs',
        columns: [
          { header: 'Date' },
          { header: 'Type' },
          { header: 'Category' },
          { header: 'Details' },
          { header: 'Amount', right: true },
        ],
        rows: costs.map((item) => [
          day(item.date),
          item.type,
          showChoice(item.category),
          words(item.details),
          money(item.amount),
        ]),
        total: ['Total', '', '', '', money(totalSpent(costs))],
        note: ownNote,
        empty: 'None linked to this event.',
      },
      { ...videoTable(data.records.filter(mine)), empty: 'None linked to this event.' },
    ],
  }
}

/* ---------- Client. Never costs, profit, pay, staff names, internal notes or other clients ---------- */

export interface ClientRows {
  events: Row[]
  records: Row[]
  video_metrics: Row[]
}

export function clientReport(
  data: ClientRows,
  clientId: string,
  period: Period,
  text: ReportText,
  context: ReportContext,
): Report {
  const { money } = helpers(context)
  const events = data.events
    .filter((event) => event.client_id === clientId && isWithin(event.event_date, period))
    .sort(newestFirst('event_date'))
  const eventIds = new Set(events.map((event) => event.id))
  const videos = data.records.filter((video) => video.event_id && eventIds.has(String(video.event_id)))
  const videoIds = new Set(videos.map((video) => video.id))
  const checks = newestChecks(data.video_metrics.filter((check) => videoIds.has(String(check.record_id)))).sort(
    (a, b) => Number(b.views) - Number(a.views),
  )
  const fees = money(sumOf(events, (event) => event.fee_charged))
  return {
    ...text,
    period: periodInWords(period),
    boxes: [
      { label: 'Events', value: showCount(events.length) },
      { label: 'Videos delivered', value: showCount(videos.filter((video) => video.status === 'delivered').length) },
      { label: 'Total views', value: showCount(sumOf(checks, (check) => check.views)) },
      { label: 'Total fees', value: fees },
    ],
    tables: [
      {
        title: 'Events',
        columns: [{ header: 'Date' }, { header: 'Event' }, { header: 'Location' }, { header: 'Fee', right: true }],
        rows: events.map((event) => [
          day(event.event_date),
          words(event.title),
          words(event.location),
          money(Number(event.fee_charged)),
        ]),
        total: ['Total', '', '', fees],
        empty: 'No events in this period.',
      },
      videoTable(videos),
      checksTable('How the videos performed', checks, checks, context),
    ],
  }
}

/* ---------- Team pay ---------- */

export interface PayFilter {
  personId: string
  payStatus: string
  period: Period
}

export function filterJobs(jobs: Row[], { personId, payStatus, period }: PayFilter): Row[] {
  return jobs
    .filter(
      (job) =>
        isWithin(job.date_done, period) &&
        (!personId || job.team_member_id === personId) &&
        (!payStatus || job.pay_status === payStatus),
    )
    .sort(newestFirst('date_done'))
}

export function teamPayReport(jobs: Row[], filter: PayFilter, text: ReportText, context: ReportContext): Report {
  const { money, name } = helpers(context)
  const shown = filterJobs(jobs, filter)
  const people = payPerPerson(shown, (id) => name('person', id))
  const total = payTotal(shown)
  const owed = payTotal(unpaidJobs(shown))
  const paid = money(sumOf([total, -owed], (amount) => amount))
  const perPerson: ReportTable = {
    title: 'Per person',
    columns: [
      { header: 'Team member' },
      ...['Jobs', 'Total pay', 'Paid', 'Still owed'].map((header) => ({ header, right: true })),
    ],
    rows: people.map((person) => [
      person.name,
      showCount(person.jobs.length),
      money(person.earned),
      money(person.paid),
      money(person.owed),
    ]),
    total: ['Total', showCount(shown.length), money(total), paid, money(owed)],
    empty: 'No jobs in this period.',
  }
  return {
    ...text,
    period: [
      filter.personId && name('person', filter.personId),
      periodInWords(filter.period),
      filter.payStatus && `${showChoice(filter.payStatus)} jobs only`,
    ]
      .filter(Boolean)
      .join(' · '),
    madeBy: context.madeBy,
    boxes: [
      { label: 'Jobs', value: showCount(shown.length) },
      { label: 'Total pay', value: money(total) },
      { label: 'Paid', value: paid },
      { label: 'Still owed', value: money(owed) },
    ],
    tables: [
      ...(filter.personId ? [] : [perPerson]),
      {
        title: 'All jobs',
        columns: [
          { header: 'Date' },
          { header: 'Team member' },
          { header: 'Job' },
          { header: 'Event' },
          { header: 'Status' },
          { header: 'Pay', right: true },
        ],
        rows: shown.map((job) => [
          day(job.date_done),
          name('person', job.team_member_id),
          choice(job.job_role),
          name('event', job.event_id),
          choice(job.pay_status),
          money(Number(job.pay_amount)),
        ]),
        total: ['Total', '', '', '', '', money(total)],
        empty: 'No jobs in this period.',
      },
    ],
  }
}

/* ---------- The Reports and Profit pages, as they are filtered on screen ---------- */

export function spendingReport(list: Spend[], period: string, context: ReportContext): Report {
  const { money, name } = helpers(context)
  const typeTotal = (type: Spend['type']) => money(totalSpent(list.filter((item) => item.type === type)))
  return {
    title: 'Spending report',
    period,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Total spent', value: money(totalSpent(list)) },
      { label: 'Expenses', value: typeTotal('Expense') },
      { label: 'Purchases', value: typeTotal('Purchase') },
      { label: 'Logistics', value: typeTotal('Logistics') },
      { label: 'Team pay', value: typeTotal('Team pay') },
    ],
    tables: [
      {
        title: 'Spending',
        columns: [
          ...['Date', 'Type', 'Category', 'Event', 'Person', 'Details'].map((header) => ({ header })),
          { header: 'Amount', right: true },
        ],
        rows: list.map((item) => [
          day(item.date),
          item.type,
          showChoice(item.category),
          name('event', item.eventId),
          name('person', item.personId),
          words(item.details),
          money(item.amount),
        ]),
        total: ['Total', '', '', '', '', '', money(totalSpent(list))],
        empty: 'No results for these filters.',
      },
    ],
  }
}

export function jobsReport(jobs: Row[], period: string, context: ReportContext): Report {
  const { money, name } = helpers(context)
  const total = payTotal(jobs)
  const owed = payTotal(unpaidJobs(jobs))
  return {
    title: 'Team jobs and pay',
    period,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Jobs', value: showCount(jobs.length) },
      { label: 'Total pay', value: money(total) },
      { label: 'Paid', value: money(sumOf([total, -owed], (amount) => amount)) },
      { label: 'Still owed', value: money(owed) },
    ],
    tables: [
      {
        title: 'Jobs',
        columns: [
          ...['Date', 'Team member', 'Job role', 'Event', 'Task', 'Status'].map((header) => ({ header })),
          { header: 'Pay', right: true },
        ],
        rows: jobs.map((job) => [
          day(job.date_done),
          name('person', job.team_member_id),
          choice(job.job_role),
          name('event', job.event_id),
          words(job.task_description),
          choice(job.pay_status),
          money(Number(job.pay_amount)),
        ]),
        total: ['Total', '', '', '', '', '', money(total)],
        empty: 'No results for these filters.',
      },
    ],
  }
}

export function videosReport(checks: Row[], period: string, context: ReportContext): Report {
  const counted = newestChecks(checks, true)
  const table = checksTable('Video metrics', checks, counted, context)
  return {
    title: 'Video metrics report',
    period,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Checks', value: showCount(checks.length) },
      ...COUNTS.map((count) => ({
        label: showChoice(count),
        value: showCount(sumOf(counted, (check) => check[count])),
      })),
    ],
    tables: [
      { ...table, note: 'Totals use the newest numbers for each video.', empty: 'No results for these filters.' },
    ],
  }
}

export function profitReport(events: EventProfit[], period: string, context: ReportContext): Report {
  const { money, profit } = helpers(context)
  const sums = (['fee_charged', 'expenses_total', 'purchases_total', 'logistics_total', 'team_pay_total'] as const).map(
    (field) => money(sumOf(events, (event) => event[field])),
  )
  const total = money(sumOf(events, (event) => event.profit))
  return {
    title: 'Profit per event',
    period,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Events', value: showCount(events.length) },
      { label: 'Fees charged', value: sums[0] },
      { label: 'Total costs', value: money(sumOf(events, totalCosts)) },
      { label: 'Profit', value: total },
    ],
    tables: [
      {
        title: 'Events',
        columns: [
          ...['Date', 'Event', 'Client'].map((header) => ({ header })),
          ...['Fee', 'Expenses', 'Purchases', 'Logistics', 'Team pay', 'Profit'].map((header) => ({
            header,
            right: true,
          })),
        ],
        rows: events.map((event) => [
          day(event.event_date),
          event.title,
          words(event.client_name),
          money(event.fee_charged),
          money(event.expenses_total),
          money(event.purchases_total),
          money(event.logistics_total),
          money(event.team_pay_total),
          profit(event.profit),
        ]),
        total: ['Total', '', '', ...sums, total],
        empty: 'No results for these filters.',
      },
    ],
  }
}

/** "Made on 1 Jan 2027 by Ada Obi". */
export function madeOn(report: Report): string {
  return `Made on ${format(new Date(), 'd MMM yyyy')}${report.madeBy ? ` by ${report.madeBy}` : ''}`
}
