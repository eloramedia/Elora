// Every calculation in the app, once. Screens, reports and the weekly email all use these,
// so the same number can never differ between two places. Nothing here touches the browser.
import { addDays, eachDayOfInterval, endOfMonth, format, parseISO, startOfMonth, startOfWeek, subWeeks } from 'date-fns'
import type { Row } from './types.ts'

/** Adds in whole kobo, because adding decimals directly drifts. */
export function sumOf<T>(rows: T[], amount: (row: T) => unknown): number {
  return rows.reduce((total, row) => total + Math.round(Number(amount(row) ?? 0) * 100), 0) / 100
}

/** What the active plans cost per month. Yearly plans count as a twelfth. */
export function monthlyCost(plan: Row): number {
  return Number(plan.cost) / (plan.billing_cycle === 'yearly' ? 12 : 1)
}

export function monthlySubscriptionCost(rows: Row[]): number {
  return activePlans(rows).reduce((total, plan) => total + monthlyCost(plan), 0)
}

export function activePlans(rows: Row[]): Row[] {
  return rows.filter((row) => row.status === 'active')
}

/* ---------- Dates, always as YYYY-MM-DD ---------- */

export interface Period {
  /** Empty means no limit. */
  from: string
  to: string
}

export const ALL_DATES: Period = { from: '', to: '' }

const iso = (date: Date) => format(date, 'yyyy-MM-dd')

export function isWithin(date: unknown, { from, to }: Period): boolean {
  if (!from && !to) return true
  if (typeof date !== 'string') return false
  return (!from || date >= from) && (!to || date <= to)
}

/** The first and last day of a month written as YYYY-MM. */
export function monthPeriod(month: string): Period {
  const first = parseISO(`${month}-01`)
  return { from: iso(startOfMonth(first)), to: iso(endOfMonth(first)) }
}

/** This month and every month that has one of these dates, as YYYY-MM with the newest first. */
export function monthsOf(dates: unknown[]): string[] {
  const known = dates.filter((date) => typeof date === 'string').map((date) => date.slice(0, 7))
  return [...new Set([format(new Date(), 'yyyy-MM'), ...known])].sort().reverse()
}

/** The last full week, Monday to Sunday, before the given day. */
export function lastWeek(day: Date): Period {
  const monday = startOfWeek(subWeeks(day, 1), { weekStartsOn: 1 })
  return { from: iso(monday), to: iso(addDays(monday, 6)) }
}

/** "1 to 31 January 2027", or as much of it as is known. */
export function periodInWords({ from, to }: Period): string {
  const long = 'd MMMM yyyy'
  if (!from && !to) return 'All dates'
  if (!to) return `From ${format(parseISO(from), long)}`
  if (!from) return `Up to ${format(parseISO(to), long)}`
  if (from === to) return format(parseISO(from), long)
  const start = from.slice(0, 7) === to.slice(0, 7) ? 'd' : from.slice(0, 4) === to.slice(0, 4) ? 'd MMMM' : long
  return `${format(parseISO(from), start)} to ${format(parseISO(to), long)}`
}

/** Every day from the first to the last. */
export function daysOf(first: string, last: unknown): string[] {
  const start = parseISO(first)
  const end = last ? parseISO(String(last)) : start
  return end < start ? [first] : eachDayOfInterval({ start, end }).map(iso)
}

/* ---------- Spending ---------- */

export type SpendType = 'Expense' | 'Purchase' | 'Logistics' | 'Team pay'

export interface Spend {
  id: string
  type: SpendType
  date: string
  category: string
  amount: number
  eventId: string | null
  personId: string | null
  details: string
  payStatus: string | null
}

export interface SpendingRows {
  expenses: Row[]
  purchases: Row[]
  logistics: Row[]
  assignments: Row[]
}

const text = (value: Row[string]) => (value === null || value === undefined ? '' : String(value))
const textOrNull = (value: Row[string]) => text(value) || null

/** Everything that counts as spending, newest first. Subscriptions are never part of it. */
export function spendingList({ expenses, purchases, logistics, assignments }: SpendingRows): Spend[] {
  const list: Spend[] = [
    ...expenses.map((row) => ({
      id: row.id,
      type: 'Expense' as const,
      date: text(row.date),
      category: text(row.category),
      amount: Number(row.amount),
      eventId: textOrNull(row.event_id),
      personId: textOrNull(row.paid_by) ?? row.created_by,
      details: text(row.notes),
      payStatus: null,
    })),
    ...purchases.map((row) => ({
      id: row.id,
      type: 'Purchase' as const,
      date: text(row.purchase_date),
      category: 'purchase',
      amount: Number(row.cost),
      eventId: textOrNull(row.event_id),
      personId: textOrNull(row.assigned_to) ?? row.created_by,
      details: [row.item, row.vendor].filter(Boolean).join(', '),
      payStatus: null,
    })),
    ...logistics.map((row) => ({
      id: row.id,
      type: 'Logistics' as const,
      date: text(row.date),
      category: text(row.type),
      amount: Number(row.amount),
      eventId: textOrNull(row.event_id),
      personId: row.created_by,
      details: text(row.description),
      payStatus: null,
    })),
    ...assignments.map((row) => ({
      id: row.id,
      type: 'Team pay' as const,
      date: text(row.date_done),
      category: text(row.job_role),
      amount: Number(row.pay_amount),
      eventId: textOrNull(row.event_id),
      personId: textOrNull(row.team_member_id),
      details: text(row.task_description),
      payStatus: text(row.pay_status),
    })),
  ]
  return list.sort((a, b) => b.date.localeCompare(a.date))
}

export const totalSpent = (list: Spend[]) => sumOf(list, (item) => item.amount)

/** An event without a fee, or a job without pay. */
export const isVoluntary = (row: Row | EventProfit) =>
  row.work_type === 'voluntary' || ('pay_status' in row && row.pay_status === 'voluntary')

/** Jobs that have not been paid yet. */
export const unpaidJobs = (jobs: Row[]) => jobs.filter((job) => job.pay_status === 'unpaid')
export const payTotal = (jobs: Row[]) => sumOf(jobs, (job) => job.pay_amount)

/* ---------- Money from clients ---------- */

export interface FeeStatus {
  fee: number
  received: number
  /** Never below 0. A client who paid too much does not lower what others owe. */
  owed: number
  /** Paid on top of the fee. */
  extra: number
}

/** What has been paid of the fee of one event. Every payment counts, whenever it came in. */
export function feeStatus(eventId: string, fee: unknown, payments: Row[]): FeeStatus {
  const received = sumOf(
    payments.filter((payment) => payment.event_id === eventId),
    (payment) => payment.amount,
  )
  const left = sumOf([Number(fee), -received], (amount) => amount)
  return { fee: Number(fee), received, owed: Math.max(left, 0), extra: Math.max(-left, 0) }
}

/* ---------- Team pay ---------- */

export interface PersonPay {
  id: string
  name: string
  jobs: Row[]
  hours: number
  earned: number
  paid: number
  owed: number
}

/** One line per person, most owed first, then A to Z. */
export function payPerPerson(jobs: Row[], nameOf: (id: string) => string): PersonPay[] {
  const people = new Map<string, Row[]>()
  for (const job of jobs) {
    const id = text(job.team_member_id)
    people.set(id, [...(people.get(id) ?? []), job])
  }
  return [...people]
    .map(([id, theirs]) => {
      const owed = payTotal(unpaidJobs(theirs))
      const earned = payTotal(theirs)
      return {
        id,
        name: nameOf(id),
        jobs: theirs.toSorted((a, b) => text(b.date_done).localeCompare(text(a.date_done))),
        hours: sumOf(theirs, (job) => job.hours_worked),
        earned,
        paid: sumOf([earned, -owed], (amount) => amount),
        owed,
      }
    })
    .sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name))
}

/* ---------- Video numbers ---------- */

/** Video numbers are running totals, so only the newest check of each video on each platform counts. */
export function newestChecks(checks: Row[], perLink = false): Row[] {
  const newest = new Map<string, Row>()
  for (const check of checks) {
    const key = [check.record_id, check.platform, perLink ? (check.video_url ?? '') : ''].join('|')
    const other = newest.get(key)
    const order = other
      ? text(check.date_checked).localeCompare(text(other.date_checked)) ||
        check.created_at.localeCompare(other.created_at)
      : 1
    if (order > 0) newest.set(key, check)
  }
  return [...newest.values()]
}

/** Videos with their total views over all platforms, most viewed first. */
export function viewsPerVideo(checks: Row[]): { id: string; views: number }[] {
  const views = new Map<string, number>()
  for (const check of newestChecks(checks)) {
    const id = text(check.record_id)
    views.set(id, (views.get(id) ?? 0) + Number(check.views))
  }
  return [...views].map(([id, total]) => ({ id, views: total })).sort((a, b) => b.views - a.views)
}

/* ---------- Profit ---------- */

/** One row of the event_profit view. The database does this sum, so it is the same everywhere. */
export interface EventProfit {
  event_id: string
  title: string
  event_date: string
  client_id: string | null
  client_name: string | null
  fee_charged: number
  expenses_total: number
  purchases_total: number
  logistics_total: number
  team_pay_total: number
  profit: number
  /** Empty for an event of one day. */
  end_date: string | null
  work_type: 'paid_event' | 'voluntary'
}

export function totalCosts(event: EventProfit): number {
  return sumOf(
    [event.expenses_total, event.purchases_total, event.logistics_total, event.team_pay_total],
    (amount) => amount,
  )
}

/* ---------- Clients ---------- */

export interface ClientFigures {
  id: string
  name: string
  type: string | null
  /** Newest first. */
  events: EventProfit[]
  voluntary: number
  income: number
  received: number
  owed: number
  costs: number
  profit: number
  videos: Row[]
  views: number
}

export interface ClientSources {
  clients: Row[]
  event_profit: EventProfit[]
  client_payments: Row[]
  records: Row[]
  video_metrics: Row[]
}

/** What each client brought in and cost, from their events in this period. */
export function clientFigures(data: ClientSources, period: Period): ClientFigures[] {
  const views = new Map(viewsPerVideo(data.video_metrics).map((video) => [video.id, video.views]))
  return data.clients.map((client) => {
    const events = data.event_profit
      .filter((event) => event.client_id === client.id && isWithin(event.event_date, period))
      .sort((a, b) => b.event_date.localeCompare(a.event_date))
    const ids = new Set(events.map((event) => event.event_id))
    const fees = events.map((event) => feeStatus(event.event_id, event.fee_charged, data.client_payments))
    const videos = data.records.filter((video) => ids.has(text(video.event_id)))
    return {
      id: client.id,
      name: text(client.name),
      type: textOrNull(client.client_type),
      events,
      voluntary: events.filter(isVoluntary).length,
      income: sumOf(events, (event) => event.fee_charged),
      received: sumOf(fees, (fee) => fee.received),
      owed: sumOf(fees, (fee) => fee.owed),
      costs: sumOf(events, totalCosts),
      profit: sumOf(events, (event) => event.profit),
      videos,
      views: sumOf(videos, (video) => views.get(video.id)),
    }
  })
}

export const rankings = ['income', 'profit', 'events', 'views'] as const
export type Ranking = (typeof rankings)[number]

export const rankedBy = (client: ClientFigures, by: Ranking) => (by === 'events' ? client.events.length : client[by])

/** Best first, then A to Z. */
export const rankClients = (clients: ClientFigures[], by: Ranking) =>
  clients.toSorted((a, b) => rankedBy(b, by) - rankedBy(a, by) || a.name.localeCompare(b.name))
