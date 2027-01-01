import { ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import PeriodFields from '../components/PeriodFields.tsx'
import Section from '../components/Section.tsx'
import Segments from '../components/Segments.tsx'
import { Empty, Field, PageHeader, Select, Stat } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import {
  ALL_DATES,
  clientFigures,
  rankClients,
  rankedBy,
  rankings,
  sumOf,
  type ClientFigures,
  type Ranking,
} from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { showChoice, showCount, showMoney } from '../lib/format.ts'
import { share } from '../lib/reportCharts.ts'
import { canAdd, fieldOf, findTable } from '../lib/tables.ts'

const SOURCES = ['clients', 'records', 'video_metrics', 'client_payments', 'event_profit'] as const
const table = findTable('clients')!

/** "Church · 3 events, 1 voluntary · ₦5,000.00 still owed" */
function inShort(client: ClientFigures, money: (amount: number) => string): string {
  const { events, voluntary, owed, type } = client
  const count = `${showCount(events.length)} ${events.length === 1 ? 'event' : 'events'}`
  return [
    type && showChoice(type),
    voluntary ? `${count}, ${showCount(voluntary)} voluntary` : count,
    owed > 0 && `${money(owed)} still owed`,
  ]
    .filter(Boolean)
    .join(' · ')
}

export default function Clients() {
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [period, setPeriod] = useState(ALL_DATES)
  const [type, setType] = useState('')
  const [by, setBy] = useState<Ranking>('income')
  const mayAdd = profile && canAdd(table, profile.role)

  const header = (
    <PageHeader
      title="Clients"
      subtitle="See who brings in the most, and open a client for the full story"
      actions={
        mayAdd && (
          <Link
            to="/entries/clients"
            state={{ add: true }}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-600 px-6 font-bold text-white transition hover:bg-brand-700 active:scale-[0.96]"
          >
            <Plus aria-hidden className="size-5" />
            Add client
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

  const money = (amount: number) => showMoney(amount, settings)
  const clients = clientFigures(data, period).filter((client) => !type || client.type === type)
  const ranked = rankClients(clients, by)
  const longest = Math.max(...ranked.map((client) => Math.abs(rankedBy(client, by))), 0)
  const income = sumOf(clients, (client) => client.income)
  const withoutClient = data.event_profit.filter((event) => !event.client_id).length
  const show = (amount: number) =>
    by === 'events' || by === 'views' ? `${showCount(amount)} ${amount === 1 ? by.slice(0, -1) : by}` : money(amount)

  return (
    <>
      {header}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3">
        <PeriodFields period={period} onChange={setPeriod} />
        <div className="col-span-2 min-w-0 lg:col-span-1">
          <Field label="Type">
            <Select
              value={type}
              onChange={setType}
              options={[
                { value: '', label: 'All types' },
                ...fieldOf(table, 'client_type').choices!.map((value) => ({ value, label: showChoice(value) })),
              ]}
            />
          </Field>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
        <Stat title="Clients" value={showCount(clients.length)} />
        <Stat title="Income" value={money(income)} hint="Fees charged" />
        <Stat tint="red" title="Still owed" value={money(sumOf(clients, (client) => client.owed))} />
        <Stat tint="blue" title="Profit" value={money(sumOf(clients, (client) => client.profit))} />
      </div>
      <Segments
        label="Rank clients by"
        value={by}
        onChange={(next) => setBy(next as Ranking)}
        options={rankings.map((value) => ({ value, label: showChoice(value) }))}
      />
      <Section title={`Top clients by ${by}`}>
        {ranked.length === 0 ? (
          <Empty>{data.clients.length === 0 ? 'No clients yet.' : 'No clients of this type yet.'}</Empty>
        ) : (
          <ol className="divide-y divide-blue-100 dark:divide-blue-900">
            {ranked.map((client, index) => {
              const amount = rankedBy(client, by)
              return (
                <li key={client.id}>
                  <Link
                    to={`/clients/${client.id}`}
                    className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3.5 transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                  >
                    <span
                      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full font-extrabold tabular-nums ${
                        index === 0 && amount > 0
                          ? 'bg-blue-600 text-white'
                          : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap justify-between gap-x-3 font-bold">
                        <span className="min-w-0 break-words">{client.name}</span>
                        <span className="tabular-nums">{show(amount)}</span>
                      </span>
                      <span aria-hidden className="mt-1.5 block h-2 rounded-full bg-(--chart-grid)">
                        {amount !== 0 && (
                          <span
                            className={`block h-2 min-w-1 rounded-full ${amount < 0 ? 'bg-(--chart-spending)' : 'bg-(--chart-income)'}`}
                            style={{ width: `${(Math.abs(amount) / longest) * 100}%` }}
                          />
                        )}
                      </span>
                      <span className="mt-1.5 block text-sm text-muted dark:text-blue-200">
                        {inShort(client, money)}
                        {by === 'income' && amount > 0 && ranked.length > 1 && ` · ${share(amount, income)} of income`}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4.5 shrink-0 text-muted dark:text-blue-200" />
                  </Link>
                </li>
              )
            })}
          </ol>
        )}
        {withoutClient > 0 && (
          <p className="mt-4 text-sm text-muted dark:text-blue-200">
            {withoutClient === 1 ? '1 event has' : `${showCount(withoutClient)} events have`} no client, so{' '}
            {withoutClient === 1 ? 'it is' : 'they are'} not counted here.{' '}
            <Link
              to="/entries/events"
              className="inline-flex min-h-11 items-center font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300"
            >
              Open events
            </Link>
          </p>
        )}
      </Section>
    </>
  )
}
