import { Banknote, CalendarDays, ChevronRight, CirclePlay, Pencil, Plus, UserX } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import EntryLine from '../components/EntryLine.tsx'
import Message from '../components/Message.tsx'
import PeriodFields from '../components/PeriodFields.tsx'
import ReportCharts from '../components/ReportCharts.tsx'
import RowForm from '../components/RowForm.tsx'
import Section from '../components/Section.tsx'
import { Button, Notice, PageHeader, Stat } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import {
  ALL_DATES,
  clientFigures,
  isVoluntary,
  newestChecks,
  rankClients,
  spendingList,
  viewsPerVideo,
} from '../lib/calc.ts'
import { useBooks } from '../lib/data.ts'
import { showChoice, showCount, showDate, showDates, showMoney } from '../lib/format.ts'
import { compareOverTime, profitChart, share } from '../lib/reportCharts.ts'
import { viewCharts } from '../lib/reportData.ts'
import { canAdd, findTable } from '../lib/tables.ts'

const SOURCES = [
  'clients',
  'records',
  'video_metrics',
  'client_payments',
  'event_profit',
  'expenses',
  'purchases',
  'logistics',
  'assignments',
] as const

const plural = (count: number, word: string) => `${showCount(count)} ${word}${count === 1 ? '' : 's'}`

export default function ClientDetail() {
  const { id } = useParams()
  const { profile, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [period, setPeriod] = useState(ALL_DATES)
  const [form, setForm] = useState<'edit' | 'event' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const back = <BackLink to="/clients" label="Clients" />

  if (!data || !profile) {
    return (
      <>
        {back}
        <Waiting error={error} retry={retry} />
      </>
    )
  }
  const row = data.clients.find((client) => client.id === id)
  const all = clientFigures(data, period)
  const client = all.find((each) => each.id === id)
  if (!row || !client) return <Message icon={UserX} title="Client not found." text="It may have been deleted." />

  const { lookups } = data
  const money = (amount: number) => showMoney(amount, settings)
  const { events, videos } = client
  const eventIds = new Set(events.map((event) => event.event_id))
  const paid = events.filter((event) => !isVoluntary(event))
  const payments = data.client_payments
    .filter((payment) => eventIds.has(String(payment.event_id)))
    .sort((a, b) => String(b.paid_on).localeCompare(String(a.paid_on)))
  const videoIds = new Set(videos.map((video) => video.id))
  const checks = data.video_metrics.filter((check) => videoIds.has(String(check.record_id)))
  const views = new Map(viewsPerVideo(checks).map((video) => [video.id, video.views]))
  const spending = spendingList(data).filter((item) => item.eventId && eventIds.has(item.eventId))

  const place = rankClients(all, 'income').indexOf(client) + 1
  const income = all.reduce((total, each) => total + each.income, 0)
  const charts = [
    compareOverTime(
      'Income and spending over time',
      events.map((event) => ({ date: event.event_date, amount: Number(event.fee_charged) })),
      spending,
      ALL_DATES,
      money,
    ),
    profitChart(
      'Profit or loss by event',
      paid.map((event) => ({ label: event.title, amount: Number(event.profit) })),
      money,
    ),
    ...viewCharts(newestChecks(checks), { settings, nameOf: lookups.nameOf }),
  ]
  const none = (what: string) => <p className="text-muted dark:text-blue-200">{what}</p>
  const list = 'divide-y divide-blue-100 dark:divide-blue-900'

  return (
    <>
      <div>
        {back}
        <PageHeader
          title={client.name}
          subtitle={[client.type && showChoice(client.type), row.contact].filter(Boolean).join(' · ') || undefined}
          actions={
            canAdd(findTable('clients')!, profile.role) && (
              <>
                <Button
                  variant="secondary"
                  icon={<Pencil aria-hidden className="size-4.5" />}
                  onClick={() => setForm('edit')}
                >
                  Edit client
                </Button>
                <Button icon={<Plus aria-hidden className="size-5" />} onClick={() => setForm('event')}>
                  Add event
                </Button>
              </>
            )
          }
        />
        {row.notes && <p className="mt-3 break-words whitespace-pre-wrap">{row.notes}</p>}
      </div>
      {notice && <Notice>{notice}</Notice>}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:max-w-xl">
        <PeriodFields period={period} onChange={setPeriod} />
      </div>
      {client.income > 0 && all.length > 1 && (
        <p className="font-medium">
          Number {place} of your {showCount(all.length)} clients by income, with {share(client.income, income)} of the
          total.
        </p>
      )}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3.5">
        <Stat
          title="Income"
          value={money(client.income)}
          hint={`${money(client.received)} received`}
          className="max-lg:col-span-2"
        />
        <Stat
          title="Still owed"
          value={money(client.owed)}
          tint={client.owed > 0 ? 'red' : undefined}
          hint="Fees not paid yet"
        />
        <Stat title="Costs" value={money(client.costs)} hint="Everything linked to their events" />
        {events.length > 0 && paid.length === 0 ? (
          <Stat title="Profit" value="Voluntary" hint="No fees, only costs" />
        ) : (
          <Stat
            tint={client.profit < 0 ? 'red' : 'blue'}
            title={client.profit < 0 ? 'Loss' : 'Profit'}
            value={money(client.profit)}
            hint="Income minus costs"
          />
        )}
        <Stat
          title="Events"
          value={showCount(events.length)}
          hint={client.voluntary ? `${showCount(client.voluntary)} voluntary` : events.length ? 'All paid' : undefined}
        />
        <Stat
          title="Videos"
          value={showCount(videos.length)}
          hint={plural(client.views, 'view')}
          className="max-lg:col-span-2"
        />
      </div>
      <ReportCharts charts={charts} />
      <Section title="Events" aside={showCount(events.length)}>
        {events.length === 0 ? (
          none(period.from || period.to ? 'No events in this period.' : 'No events yet.')
        ) : (
          <ul className={list}>
            {events.map((event) => (
              <li key={event.event_id}>
                <Link
                  to={`/events/${event.event_id}`}
                  className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3.5 transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                >
                  <EntryLine
                    badge={<CalendarDays />}
                    tint="blue"
                    title={event.title}
                    line={[
                      showDates(event.event_date, event.end_date),
                      isVoluntary(event)
                        ? `${money(-Number(event.profit))} spent`
                        : `${event.profit < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(Number(event.profit)))}`,
                    ].join(' · ')}
                    amount={isVoluntary(event) ? undefined : money(Number(event.fee_charged))}
                    status={isVoluntary(event) ? 'voluntary' : undefined}
                  />
                  <ChevronRight aria-hidden className="size-4.5 shrink-0 text-muted dark:text-blue-200" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Payments" aside={money(client.received)}>
          {payments.length === 0 ? (
            none('No payments yet.')
          ) : (
            <ul className={list}>
              {payments.map((payment) => (
                <li key={payment.id} className="py-3.5">
                  <EntryLine
                    badge={<Banknote />}
                    tint="blue"
                    title={showDate(String(payment.paid_on))}
                    line={events.find((event) => event.event_id === payment.event_id)?.title}
                    amount={money(Number(payment.amount))}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Videos" aside={showCount(videos.length)}>
          {videos.length === 0 ? (
            none('No videos yet.')
          ) : (
            <ul className={list}>
              {videos.map((video) => (
                <li key={video.id} className="py-3.5">
                  <EntryLine
                    badge={<CirclePlay />}
                    tint="blue"
                    title={video.title}
                    line={plural(views.get(video.id) ?? 0, 'view')}
                    status={String(video.status)}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      {form && (
        <RowForm
          table={findTable(form === 'edit' ? 'clients' : 'events')!}
          row={form === 'edit' ? row : null}
          given={form === 'event' ? { client_id: client.id } : undefined}
          onClose={() => setForm(null)}
          onSaved={() => {
            setNotice(form === 'edit' ? 'Client saved.' : 'Event added.')
            setForm(null)
            retry()
          }}
        />
      )}
    </>
  )
}
