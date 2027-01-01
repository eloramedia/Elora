// The charts and key points in reports. The screen, the printed page and the PDF all draw what these give back.
import {
  addDays,
  addMonths,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  format,
  parseISO,
} from 'date-fns'
import { sumOf, type Period } from './calc.ts'

export interface Bar {
  label: string
  amount: number
  /** The amount as people read it. */
  text: string
  /** The second column beside this one, when a chart compares two things over time. */
  other?: { amount: number; text: string }
}

export interface Chart {
  title: string
  /** Red for spending, blue for everything else. */
  color: 'spending' | 'income'
  /** What the two columns are, when there are two. The second one is always spending. */
  names?: [string, string]
  /** One line under the chart, when the numbers need explaining. */
  note?: string
  /** Upright columns over time, or lying bars to compare things. */
  shape: 'columns' | 'bars'
  bars: Bar[]
}

const MOST_BARS = 8
const MOST_DAYS = 31
const MOST_MONTHS = 24

interface Group<T> {
  /** What belongs together, such as an event's id. */
  key: (row: T) => string
  label: (key: string) => string
  amount: (row: T) => unknown
  show: (amount: number) => string
}

/** One total for each group, largest first. Groups that add up to nothing are left out. */
export function groupTotals<T>(rows: T[], { key, label, amount, show }: Group<T>): Bar[] {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const name = key(row)
    const group = groups.get(name)
    if (group) group.push(row)
    else groups.set(name, [row])
  }
  return [...groups]
    .map(([name, items]) => ({ label: label(name), amount: sumOf(items, amount) }))
    .filter((bar) => bar.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
    .map((bar) => ({ ...bar, text: show(bar.amount) }))
}

/** Lying bars. Past eight, the smallest are added up in one last bar. */
export function barChart(title: string, color: Chart['color'], bars: Bar[], show: (amount: number) => string): Chart {
  if (bars.length <= MOST_BARS) return { title, color, shape: 'bars', bars }
  const rest = bars.slice(MOST_BARS - 1)
  const amount = sumOf(rest, (bar) => bar.amount)
  return {
    title,
    color,
    shape: 'bars',
    bars: [...bars.slice(0, MOST_BARS - 1), { label: `${rest.length} others`, amount, text: show(amount) }],
  }
}

/** One column for each day, month or year, whichever fits the period. Empty ones are kept, so gaps show. */
export function timeChart<T>(
  title: string,
  color: Chart['color'],
  rows: T[],
  period: Period,
  date: (row: T) => string,
  amount: (row: T) => unknown,
  show: (amount: number) => string,
): Chart {
  const dates = rows.map(date).filter(Boolean).sort()
  const chart: Chart = { title, color, shape: 'columns', bars: [] }
  if (dates.length === 0 && !(period.from && period.to)) return chart
  const from = parseISO(period.from || dates[0])
  const to = parseISO(period.to || dates[dates.length - 1])
  const unit =
    differenceInCalendarDays(to, from) < MOST_DAYS
      ? { key: 'yyyy-MM-dd', label: 'd MMM', next: addDays, start: from }
      : differenceInCalendarMonths(to, from) < MOST_MONTHS
        ? { key: 'yyyy-MM', label: 'MMM yyyy', next: addMonths, start: parseISO(format(from, 'yyyy-MM-01')) }
        : { key: 'yyyy', label: 'yyyy', next: addYears, start: parseISO(format(from, 'yyyy-01-01')) }
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const key = date(row).slice(0, unit.key.length)
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  for (let step = 0, day = unit.start; day <= to; step += 1, day = unit.next(unit.start, step)) {
    const total = sumOf(groups.get(format(day, unit.key)) ?? [], amount)
    chart.bars.push({ label: format(day, unit.label), amount: total, text: show(total) })
  }
  return chart
}

/** Income and spending side by side for the same days, months or years. */
export function compareOverTime(
  title: string,
  income: { date: string; amount: number }[],
  spending: { date: string; amount: number }[],
  period: Period,
  show: (amount: number) => string,
): Chart {
  const dates = [...income, ...spending].map((row) => row.date).sort()
  if (dates.length === 0) return { title, color: 'income', shape: 'columns', bars: [] }
  const both = { from: period.from || dates[0], to: period.to || dates[dates.length - 1] }
  const draw = (rows: typeof income) =>
    timeChart(
      title,
      'income',
      rows,
      both,
      (row) => row.date,
      (row) => row.amount,
      show,
    )
  const other = draw(spending).bars
  const chart = draw(income)
  return {
    ...chart,
    names: ['Income', 'Spending'],
    bars: chart.bars.map((bar, index) => ({ ...bar, other: { amount: other[index].amount, text: other[index].text } })),
  }
}

/** Lying bars that can also be losses. The largest profits and losses are kept, best first. */
export function profitChart(
  title: string,
  events: { label: string; amount: number }[],
  show: (amount: number) => string,
) {
  const bars = events
    .filter((event) => event.amount !== 0)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .map((event) => ({ ...event, text: show(event.amount) }))
  const chart = barChart(title, 'income', bars, show)
  const last = bars.length > MOST_BARS ? [chart.bars[chart.bars.length - 1]] : []
  const kept = last.length ? chart.bars.slice(0, -1) : chart.bars
  return { ...chart, bars: [...kept.toSorted((a, b) => b.amount - a.amount), ...last] }
}

/** Charts that have something to show. One column on its own says nothing. */
export const worthDrawing = (charts: Chart[]) =>
  charts.filter((chart) => chart.bars.length > (chart.shape === 'columns' ? 1 : 0) && sizeOf(highest(chart)) > 0)

/** How long the longest bar of a pair is. A loss is as long as a profit of the same size. */
export const sizeOf = (bar: Bar) => Math.max(Math.abs(bar.amount), bar.other?.amount ?? 0)

/** The longest bar or column. It sets the scale, and is named beside columns. */
export const highest = (chart: Chart) => chart.bars.reduce((top, bar) => (sizeOf(bar) > sizeOf(top) ? bar : top))

/** "₦5,000.00", or "Income ₦5,000.00, Spending ₦2,000.00" for a pair. */
export const inFull = (chart: Chart, bar: Bar) =>
  chart.names && bar.other ? `${chart.names[0]} ${bar.text}, ${chart.names[1]} ${bar.other.text}` : bar.text

/** Losses are always red. */
export const colorOf = (chart: Chart, bar: Bar): Chart['color'] => (bar.amount < 0 ? 'spending' : chart.color)

/** The columns that get a label. They never touch, and the last one never runs off the edge. */
export function labelled({ bars }: Chart): { at: number; label: string }[] {
  const every = Math.ceil(bars.length / 6)
  return bars
    .map(({ label }, at) => ({ at, label }))
    .filter(({ at }) => at % every === 0 && (every === 1 || bars.length - at >= every / 2))
}

/** "19%", or "less than 1%". */
export function share(part: number, whole: number): string {
  const percent = Math.round((part / whole) * 100)
  return percent < 1 ? 'less than 1%' : `${percent}%`
}

/** The stretch of the same length just before. A whole month is compared with the whole month before it. */
export function periodBefore({ from, to }: Period): Period | null {
  if (!from || !to || from > to) return null
  const first = parseISO(from)
  const last = parseISO(to)
  const iso = (day: Date) => format(day, 'yyyy-MM-dd')
  const dayBefore = addDays(first, -1)
  const wholeMonth = first.getDate() === 1 && addDays(last, 1).getTime() === addMonths(first, 1).getTime()
  return {
    from: iso(wholeMonth ? addMonths(first, -1) : addDays(first, -differenceInCalendarDays(last, first) - 1)),
    to: iso(dayBefore),
  }
}
