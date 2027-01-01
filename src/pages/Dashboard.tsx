import { addDays, format, subMonths } from 'date-fns'
import { CirclePlay, Plus, Repeat, Users } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import type { TrendMonth } from '../components/TrendChart.tsx'
import Guide from '../components/Guide.tsx'
import EntryLine from '../components/EntryLine.tsx'
import Section from '../components/Section.tsx'
import { Empty, IconBadge, Loading, PageHeader, Stat } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import {
  activePlans,
  isWithin,
  monthlySubscriptionCost,
  monthPeriod,
  payTotal,
  spendingList,
  sumOf,
  totalSpent,
  unpaidJobs,
  viewsPerVideo,
  type Spend,
} from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { showChoice, showCount, showDate, showMoney, thisMonth } from '../lib/format.ts'
import { canAdd, choiceIcons, findTable, tables } from '../lib/tables.ts'

const TrendChart = lazy(() => import('../components/TrendChart.tsx'))

const SOURCES = [
  'expenses',
  'purchases',
  'logistics',
  'assignments',
  'subscriptions',
  'events',
  'records',
  'video_metrics',
] as const
const MONTHS = 6
const RENEWAL_DAYS = 30
const TOP_VIDEOS = 5

/** Expenses by category, and one bar each for purchases, logistics and team pay. */
function spendingBars(spending: Spend[]) {
  const totals = new Map<string, Spend[]>()
  for (const item of spending) {
    const name = item.type === 'Expense' ? item.category : item.type
    totals.set(name, [...(totals.get(name) ?? []), item])
  }
  const icons = {
    Purchase: findTable('purchases')!.icon,
    Logistics: findTable('logistics')!.icon,
    'Team pay': Users,
  }
  return [...totals]
    .map(([name, items]) => ({
      label: name === 'Purchase' ? 'Purchases' : showChoice(name),
      Icon: icons[name as keyof typeof icons] ?? choiceIcons[name],
      amount: totalSpent(items),
    }))
    .sort((a, b) => b.amount - a.amount)
}

export default function Dashboard() {
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const firstName = profile?.full_name?.trim().split(/\s+/)[0]
  const member = profile?.role === 'member'
  const money = (amount: number) => showMoney(amount, settings)

  const header = (
    <PageHeader
      title={firstName ? `Hello, ${firstName}` : 'Hello'}
      subtitle={`This month: ${thisMonth()}`}
      actionsOnComputer
      actions={
        profile &&
        canAdd(tables[0], profile.role) && (
          <Link
            to="/entries/expenses"
            state={{ add: true }}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-600 px-6 font-bold text-white transition hover:bg-brand-700 active:scale-[0.96]"
          >
            <Plus aria-hidden className="size-5" />
            Add expense
          </Link>
        )
      }
    />
  )
  if (!data) {
    return (
      <>
        {header}
        <Waiting error={error} retry={retry} />
      </>
    )
  }

  const now = new Date()
  const month = monthPeriod(format(now, 'yyyy-MM'))
  const spending = spendingList(data)
  const monthSpending = spending.filter((item) => isWithin(item.date, month))
  const plans = activePlans(data.subscriptions)
  const unpaid = unpaidJobs(data.assignments)
  const delivered = data.records.filter(
    (video) => video.status === 'delivered' && isWithin(video.delivery_date ?? '', month),
  )
  const eventsNow = data.events.filter((event) => isWithin(event.event_date, month))

  const bars = spendingBars(monthSpending)
  const months: TrendMonth[] = Array.from({ length: MONTHS }, (_, index) => {
    const date = subMonths(now, MONTHS - 1 - index)
    const period = monthPeriod(format(date, 'yyyy-MM'))
    return {
      label: format(date, 'MMM'),
      month: format(date, 'MMMM yyyy'),
      income: sumOf(
        data.events.filter((event) => isWithin(event.event_date, period)),
        (event) => event.fee_charged,
      ),
      spending: totalSpent(spending.filter((item) => isWithin(item.date, period))),
    }
  })

  const soon = { from: format(now, 'yyyy-MM-dd'), to: format(addDays(now, RENEWAL_DAYS), 'yyyy-MM-dd') }
  const renewals = plans
    .filter((plan) => isWithin(plan.renewal_date ?? '', soon))
    .sort((a, b) => String(a.renewal_date).localeCompare(String(b.renewal_date)))
  const topVideos = viewsPerVideo(data.video_metrics).slice(0, TOP_VIDEOS)

  return (
    <>
      {header}
      <Guide onDashboard />
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5 lg:gap-3.5">
        <Stat
          tint="red"
          title={member ? 'Your spending this month' : 'Spent this month'}
          value={money(totalSpent(monthSpending))}
          hint="Expenses, purchases, logistics, team pay"
          className="col-span-2 lg:col-span-1"
        />
        <Stat
          title={member ? 'Your subscriptions' : 'Subscriptions'}
          value={money(monthlySubscriptionCost(plans))}
          hint={`${showCount(plans.length)} active, monthly cost`}
        />
        <Link to="/team" className="flex min-w-0 rounded-3xl lg:order-last">
          <Stat
            title={member ? 'Your unpaid jobs' : 'Unpaid team pay'}
            value={money(payTotal(unpaid))}
            hint={`${showCount(unpaid.length)} ${unpaid.length === 1 ? 'job' : 'jobs'} still owed`}
            className="w-full transition-colors hover:bg-blue-100 dark:hover:bg-blue-900"
          />
        </Link>
        <Stat tint="blue" title="Events covered" value={showCount(eventsNow.length)} hint="This month" />
        <Stat tint="blue" title="Videos delivered" value={showCount(delivered.length)} hint="This month" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
        <Section title="Spending by category" aside="This month" className="lg:order-last">
          {bars.length === 0 ? (
            <Empty>No spending this month yet.</Empty>
          ) : (
            <ul className="space-y-4">
              {bars.map(({ label, Icon, amount }) => (
                <li key={label} className="flex items-center gap-3">
                  <IconBadge large>
                    <Icon />
                  </IconBadge>
                  <div className="min-w-0 flex-1">
                    <p className="flex justify-between gap-3 text-sm font-bold">
                      {label}
                      <span className="tabular-nums">{money(amount)}</span>
                    </p>
                    <div aria-hidden className="mt-1.5 h-2 rounded-full bg-blue-50 dark:bg-blue-900/60">
                      <div
                        className="h-2 min-w-1 rounded-full bg-(--chart-spending)"
                        style={{ width: `${(amount / (bars[0].amount || 1)) * 100}%` }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={member ? 'Your monthly trend' : 'Monthly trend'} aside="Last 6 months">
          <Suspense fallback={<Loading />}>
            <TrendChart months={months} withIncome={!member} symbol={settings?.currency_symbol ?? '₦'} money={money} />
          </Suspense>
        </Section>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Upcoming renewals" aside={`${RENEWAL_DAYS} days`}>
          {renewals.length === 0 ? (
            <Empty>No renewals in the next 30 days.</Empty>
          ) : (
            <ul className="divide-y divide-blue-100 dark:divide-blue-900">
              {renewals.map((plan) => (
                <li key={plan.id} className="py-3.5 first:pt-0 last:pb-0">
                  <EntryLine
                    badge={<Repeat />}
                    title={plan.tool_name}
                    line={[plan.plan, showDate(String(plan.renewal_date))].filter(Boolean).join(' · ')}
                    amount={money(Number(plan.cost))}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Top videos by views">
          {topVideos.length === 0 ? (
            <Empty>No video metrics yet.</Empty>
          ) : (
            <ul className="divide-y divide-blue-100 dark:divide-blue-900">
              {topVideos.map(({ id, views }) => (
                <li key={id} className="py-3.5 first:pt-0 last:pb-0">
                  <EntryLine
                    badge={<CirclePlay />}
                    tint="blue"
                    title={data.lookups.nameOf('video', id)}
                    line="All platforms, newest checks"
                    amount={showCount(views)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  )
}
