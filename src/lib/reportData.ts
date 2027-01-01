// Works out every report. The preview, the printed page and the PDF are all made from what
// these functions give back, so the numbers always agree. Nothing here touches the browser,
// because the weekly email is made from the same code on Supabase's server.
import { format } from 'date-fns'
import {
  activePlans,
  feeStatus,
  isVoluntary,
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
import { eventName, MISSING, showChoice, showCount, showDate, showDates, showMoney } from './format.ts'
import {
  barChart,
  compareOverTime,
  groupTotals,
  periodBefore,
  profitChart,
  share,
  timeChart,
  type Bar,
  type Chart,
} from './reportCharts.ts'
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
  /** What the numbers say, in short sentences. */
  points?: string[]
  charts?: Chart[]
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
const eventDays = (event: Row | EventProfit) =>
  event.event_date ? showDates(String(event.event_date), event.end_date) : MISSING
const nameOfEvent = (event: EventProfit) => eventName(event.title, event.client_name)
const voluntaryNote = (events: EventProfit[]) =>
  events.some(isVoluntary) ? ' Voluntary events have no fee, so they only show their costs.' : ''
const newestFirst = (field: string) => (a: Row, b: Row) => String(b[field] ?? '').localeCompare(String(a[field] ?? ''))

function helpers({ settings, nameOf }: ReportContext) {
  const money = (amount: number) => showMoney(amount, settings)
  return {
    money,
    /** The profit of one event. Voluntary work only has costs, which is not a loss. */
    result: (event: EventProfit): Cell =>
      isVoluntary(event)
        ? money(Number(event.profit))
        : { text: money(Number(event.profit)), tone: event.profit < 0 ? 'bad' : 'good' },
    fee: (event: Row | EventProfit) => (isVoluntary(event) ? 'Voluntary' : money(Number(event.fee_charged))),
    pay: (job: Row) => (isVoluntary(job) ? MISSING : money(Number(job.pay_amount))),
    profit: (amount: number): Cell => ({ text: money(amount), tone: amount < 0 ? 'bad' : 'good' }),
    name: (kind: Parameters<typeof nameOf>[0], id: unknown) => (id ? (nameOf(kind, String(id)) ?? MISSING) : MISSING),
  }
}

/* ---------- Charts used by more than one report ---------- */

const byKey = (key: (item: Spend) => string, label: (key: string) => string, show: (amount: number) => string) => ({
  key,
  label,
  show,
  amount: (item: Spend) => item.amount,
})

function spendingGroups(list: Spend[], context: ReportContext) {
  const { money, name } = helpers(context)
  return {
    categories: groupTotals(
      list,
      byKey((item) => item.category, showChoice, money),
    ),
    events: groupTotals(
      list,
      byKey(
        (item) => item.eventId ?? '',
        (id) => (id ? name('event', id) : 'No event'),
        money,
      ),
    ),
  }
}

const spendingOverTime = (list: Spend[], period: Period, money: (amount: number) => string) =>
  timeChart(
    'Spending over time',
    'spending',
    list,
    period,
    (item) => item.date,
    (item) => item.amount,
    money,
  )

function payGroups(jobs: Row[], context: ReportContext) {
  const { money, name } = helpers(context)
  const pay = (rows: Row[], field: string, label: (key: string) => string) =>
    groupTotals(rows, { key: (job) => String(job[field] ?? ''), label, amount: (job) => job.pay_amount, show: money })
  return {
    people: pay(jobs, 'team_member_id', (id) => name('person', id)),
    owed: pay(unpaidJobs(jobs), 'team_member_id', (id) => name('person', id)),
    roles: pay(jobs, 'job_role', showChoice),
  }
}

function payCharts(jobs: Row[], period: Period, context: ReportContext): Chart[] {
  const { money } = helpers(context)
  const { people, owed, roles } = payGroups(jobs, context)
  return [
    timeChart(
      'Team pay over time',
      'spending',
      jobs,
      period,
      (job) => String(job.date_done ?? ''),
      (job) => job.pay_amount,
      money,
    ),
    barChart('Pay per person', 'spending', people, money),
    barChart('Still owed per person', 'spending', owed, money),
    barChart('Pay per job role', 'spending', roles, money),
  ]
}

function viewGroups(checks: Row[], context: ReportContext) {
  const { name } = helpers(context)
  const views = (field: string, label: (key: string) => string) =>
    groupTotals(checks, {
      key: (check) => String(check[field] ?? ''),
      label,
      amount: (check) => check.views,
      show: showCount,
    })
  return { videos: views('record_id', (id) => name('video', id)), platforms: views('platform', words) }
}

export function viewCharts(checks: Row[], context: ReportContext): Chart[] {
  const { videos, platforms } = viewGroups(checks, context)
  return [
    barChart('Views per video', 'income', videos, showCount),
    barChart('Views per platform', 'income', platforms, showCount),
  ]
}

/** "Transport is the biggest category: ₦45,000.00, 19% of the total." Left out when there is nothing to compare. */
const biggest = (bars: Bar[], total: number, sentence: string) =>
  bars.length > 1
    ? [`${bars[0].label} ${sentence}: ${bars[0].text}, ${share(bars[0].amount, total)} of the total.`]
    : []

/** Compares a total with the same stretch of time just before it. */
function change(
  total: number,
  period: Period,
  totalIn: (period: Period) => number,
  show: (amount: number) => string,
  what: string,
): string[] {
  const before = periodBefore(period)
  if (!before) return []
  const old = totalIn(before)
  const when = periodInWords(before)
  if (old === 0) return [`Nothing to compare with: there was no ${what} from ${when}.`]
  const difference = sumOf([total, -old], (amount) => amount)
  if (difference === 0) return [`Total ${what} is the same as from ${when}.`]
  return [
    `Total ${what} is ${show(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than from ${when}, when it was ${show(old)}.`,
  ]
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
  client_payments: Row[]
  event_profit: EventProfit[]
}

export function summaryReport(data: SummaryRows, period: Period, text: ReportText, context: ReportContext): Report {
  const { money, result, fee } = helpers(context)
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
  const clients = clientMoney(events, data.client_payments)
  const grouped = [...groups.values()].sort((a, b) => totalSpent(b) - totalSpent(a))

  const fees = sumOf(events, (event) => event.fee_charged)
  const spent = totalSpent(spending)
  return {
    ...text,
    period: periodInWords(period),
    madeBy: context.madeBy,
    boxes: [
      { label: 'Fees charged', value: money(fees) },
      { label: 'Received from clients', value: money(clients.received) },
      { label: 'Still owed by clients', value: money(clients.owed) },
      { label: 'Total spent', value: money(spent) },
      { label: 'Fees minus spending', value: money(sumOf([fees, -spent], (amount) => amount)) },
      { label: 'Team pay still owed', value: money(payTotal(unpaidJobs(jobs))) },
    ],
    charts: [
      spendingOverTime(spending, period, money),
      barChart('Spending by category', 'spending', spendingGroups(spending, context).categories, money),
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
          eventDays(event),
          event.title,
          words(event.client_name),
          fee(event),
          money(totalCosts(event)),
          result(event),
        ]),
        total: [
          'Total',
          '',
          '',
          money(fees),
          money(sumOf(events, totalCosts)),
          money(sumOf(events, (event) => event.profit)),
        ],
        note: `Costs are everything linked to the event, even if it was paid in another month.${voluntaryNote(events)}`,
        empty: 'No events in this period.',
      },
      clientMoneyTable(events, data.client_payments, context),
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

/** Fee, received and still owed for each event, with the sums. */
function clientMoney(events: EventProfit[], payments: Row[]) {
  const rows = events
    .map((event) => ({ event, ...feeStatus(event.event_id, event.fee_charged, payments) }))
    // Nothing is owed for voluntary work, but a gift still counts.
    .filter((row) => !isVoluntary(row.event) || row.received > 0)
  return { rows, received: sumOf(rows, (row) => row.received), owed: sumOf(rows, (row) => row.owed) }
}

function clientMoneyTable(events: EventProfit[], payments: Row[], context: ReportContext): ReportTable {
  const { money } = helpers(context)
  const { rows, received, owed } = clientMoney(events, payments)
  const extra = rows.some((row) => row.extra > 0 && !isVoluntary(row.event))
  return {
    title: 'What clients have paid',
    columns: [
      { header: 'Event' },
      { header: 'Client' },
      ...['Fee charged', 'Received', 'Still owed'].map((header) => ({ header, right: true })),
    ],
    rows: rows.map((row) => [
      row.event.title,
      words(row.event.client_name),
      isVoluntary(row.event) ? 'Voluntary' : money(row.fee),
      money(row.received),
      row.owed > 0 ? { text: money(row.owed), tone: 'bad' } : money(0),
    ]),
    total: ['Total', '', money(sumOf(rows, (row) => row.fee)), money(received), money(owed)],
    note: `Every payment for these events counts, whenever it came in.${extra ? ' Some clients paid more than the fee.' : ''}`,
    empty: 'No events in this period.',
  }
}

/** How many events made a profit or a loss, and how much. */
function profitAndLossTable(events: EventProfit[], context: ReportContext): ReportTable {
  const { money, profit } = helpers(context)
  const free = events.filter(isVoluntary)
  const paid = events.filter((event) => !isVoluntary(event))
  const gains = paid.filter((event) => event.profit > 0)
  const losses = paid.filter((event) => event.profit < 0)
  const even = paid.length - gains.length - losses.length
  const total = (list: EventProfit[]) => sumOf(list, (event) => event.profit)
  return {
    title: 'Profits and losses',
    columns: [{ header: 'Result' }, { header: 'Events', right: true }, { header: 'Amount', right: true }],
    rows: events.length
      ? [
          ['Made a profit', showCount(gains.length), { text: money(total(gains)), tone: 'good' }],
          ['Made a loss', showCount(losses.length), losses.length ? profit(total(losses)) : money(0)],
          ...(even ? [['Broke even', showCount(even), money(0)]] : []),
          ...(free.length ? [['Voluntary, costs only', showCount(free.length), money(total(free))]] : []),
        ]
      : [],
    total: ['Together', showCount(events.length), money(total(events))],
    empty: 'No events in this period.',
  }
}

/** What was charged and spent for each event, with every kind of production cost. */
function productionTable(events: EventProfit[], context: ReportContext): ReportTable {
  const { money, result, fee } = helpers(context)
  const fields = ['fee_charged', 'expenses_total', 'purchases_total', 'logistics_total', 'team_pay_total'] as const
  return {
    title: 'Fee and production cost for each event',
    columns: [
      { header: 'Event' },
      ...['Fee charged', 'Expenses', 'Purchases', 'Logistics', 'Team pay', 'Total spent', 'Profit or loss'].map(
        (header) => ({
          header,
          right: true,
        }),
      ),
    ],
    rows: events.map((event) => [
      nameOfEvent(event),
      fee(event),
      ...fields.slice(1).map((field) => money(Number(event[field]))),
      money(totalCosts(event)),
      result(event),
    ]),
    total: [
      'Total',
      ...fields.map((field) => money(sumOf(events, (event) => event[field]))),
      money(sumOf(events, totalCosts)),
      money(sumOf(events, (event) => event.profit)),
    ],
    note: `Costs are everything linked to the event, even if it was paid in another month.${voluntaryNote(events)}`,
    empty: 'No events in this period.',
  }
}

const clientPart = ({ received, owed }: { received: number; owed: number }) => ({ received, unpaidFees: owed })

/** Income, costs and profit for the Reports page, each beside the period before. */
export function overviewReport(
  data: SummaryRows,
  period: Period,
  inWords: string,
  /** Whether something belongs to the chosen event or client. */
  only: (eventId: string | null) => boolean,
  context: ReportContext,
): Report {
  const { money } = helpers(context)
  const mine = (rows: Row[]) => rows.filter((row) => only(row.event_id ? String(row.event_id) : null))
  const chosen: SummaryRows = {
    subscriptions: data.subscriptions,
    client_payments: data.client_payments,
    event_profit: data.event_profit.filter((event) => only(event.event_id)),
    expenses: mine(data.expenses),
    purchases: mine(data.purchases),
    logistics: mine(data.logistics),
    assignments: mine(data.assignments),
  }
  const all = spendingList(chosen)
  const figures = (within: Period) => {
    const events = chosen.event_profit.filter((event) => isWithin(event.event_date, within))
    const spending = all.filter((item) => isWithin(item.date, within))
    const income = sumOf(events, (event) => event.fee_charged)
    const costs = totalSpent(spending)
    return {
      events,
      spending,
      income,
      ...clientPart(clientMoney(events, chosen.client_payments)),
      costs,
      profit: sumOf([income, -costs], (amount) => amount),
      owed: payTotal(unpaidJobs(chosen.assignments.filter((job) => isWithin(job.date_done, within)))),
    }
  }
  const now = figures(period)
  const result = (amount: number) => (amount < 0 ? 'Loss' : 'Profit')
  const before = periodBefore(period)
  const old = before && figures(before)
  const lines = [
    ['Income (fees charged)', 'income'],
    ['Received from clients', 'received'],
    ['Still owed by clients', 'unpaidFees'],
    ['Total spent', 'costs'],
    ['Profit or loss', 'profit'],
    ['Team pay still owed', 'owed'],
  ] as const
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${money(amount)}`
  const categories = spendingGroups(now.spending, context).categories
  const newest = now.events.toSorted((a, b) => b.event_date.localeCompare(a.event_date))
  const byProfit = now.events.toSorted((a, b) => Number(b.profit) - Number(a.profit))
  const free = now.events.filter(isVoluntary)
  const losses = now.events.filter((event) => event.profit < 0 && !isVoluntary(event))
  const comparison: ReportTable[] =
    before && old
      ? [
          {
            title: 'Compared with the period before',
            columns: [
              { header: 'Figure' },
              ...['This period', 'Before', 'Change'].map((header) => ({ header, right: true })),
            ],
            rows: lines.map(([label, key]) => [
              label,
              money(now[key]),
              money(old[key]),
              signed(sumOf([now[key], -old[key]], (amount) => amount)),
            ]),
            note: `Before means ${periodInWords(before)}. Profit or loss is the fees minus what was spent in the period. Subscriptions are not included.`,
            empty: '',
          },
        ]
      : []
  return {
    title: 'Overview report',
    period: inWords,
    madeBy: context.madeBy,
    boxes: lines.map(([label, key]) => ({
      label: key === 'profit' ? result(now.profit) : label,
      value: money(now[key]),
    })),
    points: [
      ...(now.income > 0 && now.profit > 0
        ? [`After spending, ${share(now.profit, now.income)} of your income was left.`]
        : []),
      ...(now.profit < 0 ? [`You spent ${money(-now.profit)} more than you earned.`] : []),
      ...biggest(categories, now.costs, 'is the biggest cost'),
      ...(byProfit.length > 1 && byProfit[0].profit > 0
        ? [`${nameOfEvent(byProfit[0])} made the most profit: ${money(Number(byProfit[0].profit))}.`]
        : []),
      ...(losses.length > 0
        ? [
            `${losses.length === 1 ? `${nameOfEvent(losses[0])} made a loss` : `${losses.length} events made a loss`} of ${money(sumOf(losses, (event) => -event.profit))}.`,
          ]
        : []),
      ...(free.length > 0
        ? [
            `${free.length === 1 ? '1 voluntary event' : `${free.length} voluntary events`} cost you ${money(sumOf(free, totalCosts))}, with no fee charged.`,
          ]
        : []),
      ...(now.unpaidFees > 0 ? [`Clients still owe you ${money(now.unpaidFees)} for these events.`] : []),
    ],
    charts: [
      compareOverTime(
        'Income and spending over time',
        now.events.map((event) => ({ date: event.event_date, amount: Number(event.fee_charged) })),
        now.spending,
        period,
        money,
      ),
      barChart('Spending by category', 'spending', categories, money),
      profitChart(
        'Profit or loss by event',
        now.events
          .filter((event) => !isVoluntary(event))
          .map((event) => ({ label: nameOfEvent(event), amount: Number(event.profit) })),
        money,
      ),
    ],
    tables: [
      ...comparison,
      profitAndLossTable(now.events, context),
      clientMoneyTable(newest, chosen.client_payments, context),
      productionTable(newest, context),
      summaryReport(chosen, period, { title: '' }, context).tables[0],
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
  client_payments: Row[]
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
  const { money, name, pay, fee: feeOf } = helpers(context)
  const voluntary = isVoluntary(event)
  const mine = (row: Row) => row.event_id === event.event_id
  const jobs = data.assignments.filter(mine).sort(newestFirst('date_done'))
  const costs = spendingList({ ...data, assignments: [] })
    .filter((item) => item.eventId === event.event_id)
    .reverse()
  const fee = feeStatus(event.event_id, event.fee_charged, data.client_payments)
  const payments = data.client_payments.filter(mine).sort(newestFirst('paid_on'))
  const ownNote = limited ? 'Showing only your own entries.' : undefined
  return {
    ...text,
    period: [eventDays(event), event.client_name, event.location].filter(Boolean).join(' · '),
    madeBy: context.madeBy,
    boxes: [
      { label: 'Fee charged', value: feeOf(event) },
      ...(limited
        ? []
        : [
            { label: 'Received from client', value: money(fee.received) },
            { label: 'Still owed by client', value: money(fee.owed) },
            { label: 'Total costs', value: money(totalCosts(event)) },
            ...(voluntary ? [] : [{ label: event.profit < 0 ? 'Loss' : 'Profit', value: money(event.profit) }]),
            { label: 'Team pay still owed', value: money(payTotal(unpaidJobs(jobs))) },
          ]),
    ],
    charts: limited
      ? []
      : [
          barChart(
            'Where the money went',
            'spending',
            spendingGroups(
              spendingList(data).filter((item) => item.eventId === event.event_id),
              context,
            ).categories,
            money,
          ),
        ],
    tables: [
      ...(limited
        ? []
        : [
            {
              title: 'Client payments',
              columns: [{ header: 'Date' }, { header: 'Notes' }, { header: 'Amount', right: true }],
              rows: payments.map((payment) => [
                day(payment.paid_on),
                words(payment.notes),
                money(Number(payment.amount)),
              ]),
              total: ['Total', '', money(fee.received)],
              note: fee.extra > 0 && !voluntary ? `The client paid ${money(fee.extra)} more than the fee.` : undefined,
              empty: 'No payments yet.',
            },
          ]),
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
          pay(job),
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
  const { money, fee } = helpers(context)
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
    charts: viewCharts(checks, context),
    tables: [
      {
        title: 'Events',
        columns: [{ header: 'Date' }, { header: 'Event' }, { header: 'Location' }, { header: 'Fee', right: true }],
        rows: events.map((event) => [eventDays(event), words(event.title), words(event.location), fee(event)]),
        total: ['Total', '', '', fees],
        empty: 'No events in this period.',
      },
      videoTable(videos),
      checksTable('How the videos performed', checks, checks, context),
    ],
  }
}

/* ---------- Team pay ---------- */

function voluntaryBox(jobs: Row[]) {
  const count = jobs.filter(isVoluntary).length
  return count ? [{ label: 'Voluntary jobs', value: showCount(count) }] : []
}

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
  const { money, name, pay } = helpers(context)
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
      ...voluntaryBox(shown),
    ],
    charts: payCharts(shown, filter.period, context),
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
          pay(job),
        ]),
        total: ['Total', '', '', '', '', money(total)],
        empty: 'No jobs in this period.',
      },
    ],
  }
}

/* ---------- The Reports and Profit pages, as they are filtered on screen ---------- */

/** What the person filtered by. */
export interface Filtered<T> {
  period: Period
  /** All the filters, for the top of the report. */
  inWords: string
  /** The same filters on another period, to compare with. */
  listIn: (period: Period) => T[]
}

export function spendingReport(list: Spend[], filtered: Filtered<Spend>, context: ReportContext): Report {
  const { money, name } = helpers(context)
  const { categories, events } = spendingGroups(list, context)
  const total = totalSpent(list)
  const typeTotal = (type: Spend['type']) => money(totalSpent(list.filter((item) => item.type === type)))
  return {
    title: 'Spending report',
    period: filtered.inWords,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Total spent', value: money(totalSpent(list)) },
      { label: 'Expenses', value: typeTotal('Expense') },
      { label: 'Purchases', value: typeTotal('Purchase') },
      { label: 'Logistics', value: typeTotal('Logistics') },
      { label: 'Team pay', value: typeTotal('Team pay') },
    ],
    points: [
      ...biggest(categories, total, 'is the biggest category'),
      ...biggest(events.length > 1 ? events.filter((bar) => bar.label !== 'No event') : [], total, 'cost the most'),
      ...change(total, filtered.period, (period) => totalSpent(filtered.listIn(period)), money, 'spending'),
    ],
    charts: [
      spendingOverTime(list, filtered.period, money),
      barChart('Spending by category', 'spending', categories, money),
      barChart('Spending by event', 'spending', events, money),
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

export function jobsReport(jobs: Row[], filtered: Filtered<Row>, context: ReportContext): Report {
  const { money, name, pay } = helpers(context)
  const total = payTotal(jobs)
  const owed = payTotal(unpaidJobs(jobs))
  const groups = payGroups(jobs, context)
  return {
    title: 'Team jobs and pay',
    period: filtered.inWords,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Jobs', value: showCount(jobs.length) },
      { label: 'Total pay', value: money(total) },
      { label: 'Paid', value: money(sumOf([total, -owed], (amount) => amount)) },
      { label: 'Still owed', value: money(owed) },
      ...voluntaryBox(jobs),
    ],
    points: [
      ...biggest(groups.people, total, 'earned the most'),
      ...biggest(groups.roles, total, 'is the job that cost the most'),
      ...(groups.owed.length > 0
        ? [`${money(owed)} is still owed to ${groups.owed.length === 1 ? '1 person' : `${groups.owed.length} people`}.`]
        : []),
      ...change(total, filtered.period, (period) => payTotal(filtered.listIn(period)), money, 'team pay'),
    ],
    charts: payCharts(jobs, filtered.period, context),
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
          pay(job),
        ]),
        total: ['Total', '', '', '', '', '', money(total)],
        empty: 'No results for these filters.',
      },
    ],
  }
}

export function videosReport(checks: Row[], inWords: string, context: ReportContext): Report {
  const counted = newestChecks(checks, true)
  const { videos, platforms } = viewGroups(counted, context)
  const views = sumOf(counted, (check) => check.views)
  const table = checksTable('Video metrics', checks, counted, context)
  return {
    title: 'Video metrics report',
    period: inWords,
    madeBy: context.madeBy,
    boxes: [
      { label: 'Checks', value: showCount(checks.length) },
      ...COUNTS.map((count) => ({
        label: showChoice(count),
        value: showCount(sumOf(counted, (check) => check[count])),
      })),
    ],
    points: [...biggest(videos, views, 'has the most views'), ...biggest(platforms, views, 'brought the most views')],
    charts: viewCharts(counted, context),
    tables: [
      { ...table, note: 'Totals use the newest numbers for each video.', empty: 'No results for these filters.' },
    ],
  }
}

export function profitReport(events: EventProfit[], period: string, context: ReportContext): Report {
  const { money, result, fee } = helpers(context)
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
          eventDays(event),
          event.title,
          words(event.client_name),
          fee(event),
          money(event.expenses_total),
          money(event.purchases_total),
          money(event.logistics_total),
          money(event.team_pay_total),
          result(event),
        ]),
        total: ['Total', '', '', ...sums, total],
        note: voluntaryNote(events).trim() || undefined,
        empty: 'No results for these filters.',
      },
    ],
  }
}

/** "Made on 1 Jan 2027 by Ada Obi". */
export function madeOn(report: Report): string {
  return `Made on ${format(new Date(), 'd MMM yyyy')}${report.madeBy ? ` by ${report.madeBy}` : ''}`
}
