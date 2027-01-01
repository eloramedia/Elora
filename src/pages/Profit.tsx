import { useState } from 'react'
import { Link } from 'react-router-dom'
import PeriodFields from '../components/PeriodFields.tsx'
import ReportButtons from '../components/ReportButtons.tsx'
import { PrintedReport } from '../components/ReportPaper.tsx'
import { Empty, Field, PageHeader, Select, Stat, Table } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { ALL_DATES, isVoluntary, isWithin, periodInWords, sumOf, totalCosts, type EventProfit } from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { saveCsv } from '../lib/files.ts'
import { MISSING, showCount, showDates, showMoney } from '../lib/format.ts'
import { profitReport } from '../lib/reportData.ts'

const SOURCES = ['event_profit'] as const

const linkLook = 'font-bold text-blue-700 underline underline-offset-4 dark:text-blue-300'

const costs = [
  { header: 'Fee', field: 'fee_charged' },
  { header: 'Expenses', field: 'expenses_total' },
  { header: 'Purchases', field: 'purchases_total' },
  { header: 'Logistics', field: 'logistics_total' },
  { header: 'Team pay', field: 'team_pay_total' },
] as const

export default function Profit() {
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [period, setPeriod] = useState(ALL_DATES)
  const [clientId, setClientId] = useState('')
  const header = (
    <PageHeader
      title="Profit per event"
      subtitle="Fee charged minus expenses, purchases, logistics and team pay linked to the event"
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

  const { lookups } = data
  const money = (amount: number) => showMoney(amount, settings)
  const events = data.event_profit
    .filter((event) => isWithin(event.event_date, period) && (!clientId || event.client_id === clientId))
    .sort((a, b) => b.event_date.localeCompare(a.event_date))
  const amountOf = (event: EventProfit, field: (typeof costs)[number]['field']) =>
    field === 'fee_charged' && isVoluntary(event) ? 'Voluntary' : money(event[field])
  const client = clientId && lookups.nameOf('client', clientId)
  const report = profitReport(events, [client, periodInWords(period)].filter(Boolean).join(' · '), {
    settings,
    nameOf: lookups.nameOf,
    madeBy: profile?.full_name ?? undefined,
  })
  // Voluntary work only has costs, which is not a loss.
  const profitOf = (event: EventProfit) => (
    <span
      className={
        isVoluntary(event)
          ? ''
          : event.profit < 0
            ? 'text-brand-700 dark:text-brand-300'
            : 'text-emerald-700 dark:text-emerald-300'
      }
    >
      {money(event.profit)}
    </span>
  )

  return (
    <>
      <div className="space-y-6 print:hidden">
        {header}
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3">
          <PeriodFields period={period} onChange={setPeriod} />
          <div className="col-span-2 min-w-0 lg:col-span-1">
            <Field label="Client">
              <Select
                value={clientId}
                onChange={setClientId}
                options={[
                  { value: '', label: 'All clients' },
                  ...lookups.clients.map((each) => ({ value: each.id, label: each.name })),
                ]}
              />
            </Field>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3.5">
          <Stat title="Events" value={showCount(events.length)} />
          <Stat title="Fees charged" value={money(sumOf(events, (event) => event.fee_charged))} />
          <Stat tint="red" title="Total costs" value={money(sumOf(events, totalCosts))} />
          <Stat tint="blue" title="Profit" value={money(sumOf(events, (event) => event.profit))} />
        </div>
        <ReportButtons
          report={report}
          disabled={events.length === 0}
          onExport={() =>
            saveCsv(
              'elora-profit',
              [
                'event_date',
                'last_day',
                'event',
                'client',
                'work_type',
                'fee_charged',
                'expenses',
                'purchases',
                'logistics',
                'team_pay',
                'profit',
              ],
              events.map((event) => [
                event.event_date,
                event.end_date,
                event.title,
                event.client_name,
                event.work_type,
                ...costs.map(({ field }) => event[field]),
                event.profit,
              ]),
            )
          }
        />
        {events.length === 0 ? (
          <Empty>{data.event_profit.length === 0 ? 'No events yet.' : 'No results for these filters.'}</Empty>
        ) : (
          <Table
            caption="Profit per event"
            rows={events}
            rowKey={(event) => event.event_id}
            columns={[
              {
                header: 'Date',
                cell: (event) => (
                  <span className="whitespace-nowrap">{showDates(event.event_date, event.end_date)}</span>
                ),
              },
              {
                header: 'Event',
                cell: (event) => (
                  <Link to={`/events/${event.event_id}`} className={`inline-flex min-h-11 items-center ${linkLook}`}>
                    {event.title}
                  </Link>
                ),
              },
              { header: 'Client', cell: (event) => event.client_name ?? MISSING },
              ...costs.map(({ header: name, field }) => ({
                header: name,
                numeric: true,
                cell: (event: EventProfit) => amountOf(event, field),
              })),
              { header: 'Profit', numeric: true, cell: profitOf },
            ]}
            phoneRow={(event) => (
              <article className="py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/events/${event.event_id}`}
                      className={`inline-flex min-h-11 items-center break-words ${linkLook}`}
                    >
                      {event.title}
                    </Link>
                    <p className="text-sm text-muted dark:text-blue-200">
                      {[showDates(event.event_date, event.end_date), event.client_name].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <p className="shrink-0 text-right font-extrabold tabular-nums">
                    <span className="block text-xs font-semibold text-muted dark:text-blue-200">
                      {isVoluntary(event) ? 'Costs only' : event.profit < 0 ? 'Loss' : 'Profit'}
                    </span>
                    {profitOf(event)}
                  </p>
                </div>
                <dl className="mt-3 space-y-1.5 text-sm">
                  {costs.map(({ header: name, field }) => (
                    <div key={field} className="flex justify-between gap-3">
                      <dt className="text-muted dark:text-blue-200">{name}</dt>
                      <dd className="font-bold tabular-nums">{amountOf(event, field)}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            )}
          />
        )}
      </div>
      <PrintedReport report={report} />
    </>
  )
}
