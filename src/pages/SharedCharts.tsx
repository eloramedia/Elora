import { format, parseISO } from 'date-fns'
import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import ReportCharts from '../components/ReportCharts.tsx'
import { Empty, Stat } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { sumOf } from '../lib/calc.ts'
import { showChoice, showCount, showMoney } from '../lib/format.ts'
import { worthDrawing, type Chart } from '../lib/reportCharts.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'

interface Month {
  month: string
  income: number
  spending: number
  events: number
  voluntary: number
  videos: number
}

/** What the database gives to someone with the link. Money is in percent unless an admin turned amounts on. */
interface Shared {
  show_amounts: boolean
  currency_symbol: string | null
  locale: string | null
  months: Month[]
  categories: { name: string; amount: number }[]
  platforms: { name: string; views: number }[]
}

const counted = (count: number, one: string, many: string) => `${showCount(count)} ${count === 1 ? one : many}`

function chartsOf({ show_amounts, currency_symbol, locale, months, categories, platforms }: Shared): Chart[] {
  const money = (amount: number) =>
    show_amounts
      ? showMoney(Number(amount), {
          currency_code: '',
          currency_symbol: currency_symbol ?? '₦',
          locale: locale ?? 'en-NG',
        })
      : `${amount}%`
  const label = ({ month }: Month) => format(parseISO(month), 'MMM')
  const perMonth = (title: string, count: (month: Month) => number, one: string, many: string): Chart => ({
    title,
    color: 'income',
    shape: 'columns',
    bars: months.map((month) => ({
      label: label(month),
      amount: count(month),
      text: counted(count(month), one, many),
    })),
  })
  const voluntary = sumOf(months, (month) => month.voluntary)
  const paid = sumOf(months, (month) => month.events) - voluntary
  return [
    {
      title: 'Income and spending',
      color: 'income',
      shape: 'columns',
      names: ['Income', 'Spending'],
      note: show_amounts ? undefined : 'Each column is compared with the tallest one, which is 100%.',
      bars: months.map((month) => ({
        label: label(month),
        amount: Number(month.income),
        text: money(month.income),
        other: { amount: Number(month.spending), text: money(month.spending) },
      })),
    },
    {
      title: 'Where the money goes',
      color: 'spending',
      shape: 'bars',
      note: show_amounts ? undefined : 'Each part of all spending, which is 100%.',
      bars: categories.map(({ name, amount }) => ({
        label: showChoice(name),
        amount: Number(amount),
        text: money(amount),
      })),
    },
    perMonth('Events each month', (month) => month.events, 'event', 'events'),
    perMonth('Videos delivered each month', (month) => month.videos, 'video', 'videos'),
    {
      title: 'Paid and voluntary work',
      color: 'income',
      shape: 'bars',
      bars: [
        { label: 'Paid events', amount: paid, text: showCount(paid) },
        { label: 'Voluntary events', amount: voluntary, text: showCount(voluntary) },
      ].filter((bar) => bar.amount > 0),
    },
    {
      title: 'Video views by platform',
      color: 'income',
      shape: 'bars',
      note: 'All videos so far, newest numbers.',
      bars: platforms.map(({ name, views }) => ({
        label: name,
        amount: Number(views),
        text: showCount(Number(views)),
      })),
    },
  ]
}

/** The charts for people who have the link an admin shared. They need no login and can change nothing. */
export default function SharedCharts() {
  // The secret part comes after the #, which browsers never send to the website's server.
  const token = useLocation().hash.slice(1)
  const [data, setData] = useState<Shared | null>()
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    const { data: answer, error: problem } = await supabase().rpc('read_shared_charts', { link_token: token })
    if (problem) setError(friendlyError(problem))
    else setData(answer as Shared | null)
  }, [token])

  useEffect(() => {
    // Waits for the page itself first.
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  const charts = data ? chartsOf(data) : []
  const months = data?.months ?? []
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 px-4 pt-8 pb-10 sm:px-8">
      <header className="flex items-center gap-4">
        <img src="/favicon.svg" alt="" width="56" height="56" className="size-14 shrink-0" />
        <div className="min-w-0">
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight">Elora Media in charts</h1>
          {months.length > 0 && (
            <p className="text-muted dark:text-blue-200">
              {format(parseISO(months[0].month), 'MMMM yyyy')} to{' '}
              {format(parseISO(months[months.length - 1].month), 'MMMM yyyy')}
            </p>
          )}
        </div>
      </header>
      <main className="flex-1 space-y-6">
        {data === undefined ? (
          <Waiting error={error} retry={() => void load()} />
        ) : data === null ? (
          <Empty>This link is switched off or not complete. Ask Elora Media for a new one.</Empty>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3.5">
              <Stat title="Events covered" value={showCount(sumOf(months, (month) => month.events))} tint="red" />
              <Stat title="Videos delivered" value={showCount(sumOf(months, (month) => month.videos))} tint="blue" />
              <Stat
                title="Video views so far"
                value={showCount(sumOf(data.platforms, (platform) => platform.views))}
                className="col-span-2 lg:col-span-1"
              />
            </div>
            {worthDrawing(charts).length > 0 ? (
              <ReportCharts charts={charts} />
            ) : (
              <Empty>No charts yet. They appear here as Elora Media adds its work.</Empty>
            )}
          </>
        )}
      </main>
      <footer className="text-sm text-muted dark:text-blue-200">View only. Shared by Elora Media.</footer>
    </div>
  )
}
