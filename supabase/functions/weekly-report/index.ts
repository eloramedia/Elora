// Supabase Edge Function: weekly-report
// Makes last week's report and emails it, with the PDF, to every admin and to the people
// an admin picked. The database calls it on Mondays (sql/003_weekly_schedule.sql).
// Turn OFF "Verify JWT" for this function: the code below checks the caller itself.
//
// It shares its sums and the PDF with the app, so it is packed into one file before it is uploaded:
//   npm run pack:weekly-report
// That writes dist-functions/weekly-report.js, which is what Supabase runs.
//
// Secrets to add in Supabase: APP_URLS (shared with manage-team), SMTP_USER and SMTP_PASSWORD.
// SMTP_HOST is smtp.gmail.com unless it is set. Supabase blocks ports 25 and 587, so 465 is used.
import { createClient } from '@supabase/supabase-js'
import nodemailer from 'nodemailer'
import { lastWeek, type EventProfit } from '../../../src/lib/calc.ts'
import { weeklyReport } from '../../../src/lib/reportData.ts'
import { makePdf, pdfName } from '../../../src/lib/reportPdf.ts'
import type { Profile, Row, Settings } from '../../../src/lib/types.ts'
import { emailFor } from './email.ts'

const PAGE = 1000

const reply = (body: unknown, status = 200) => Response.json(body, { status })

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`The secret ${name} is missing`)
  return value
}

// Newer projects have the *_KEYS version, a JSON list of named keys.
function serverKey(): string {
  const many = Deno.env.get('SUPABASE_SECRET_KEYS')
  return (many && JSON.parse(many)['default']) || setting('SUPABASE_SERVICE_ROLE_KEY')
}

async function asBase64(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`${url} could not be loaded`)
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return btoa(text)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Not allowed.' }, 405)
  try {
    const server = createClient(setting('SUPABASE_URL'), serverKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // 1. Only the database's own schedule may start this
    const key = req.headers.get('x-report-key') ?? ''
    const { data: known, error: keyError } = await server.rpc('weekly_report_key_matches', { key })
    if (keyError) throw keyError
    if (!known) return reply({ error: 'Not allowed.' }, 403)

    const loadAll = async <T = Row>(table: string, order = 'id'): Promise<T[]> => {
      const rows: T[] = []
      for (;;) {
        const { data, error } = await server
          .from(table)
          .select('*')
          .order(order)
          .range(rows.length, rows.length + PAGE - 1)
        if (error) throw error
        rows.push(...(data as T[]))
        if (data.length < PAGE) return rows
      }
    }

    // 2. Who still needs it
    const now = new Date()
    const week = lastWeek(now).from
    const [people, chosen, sends] = await Promise.all([
      loadAll<Profile>('profiles'),
      loadAll<{ user_id: string }>('report_recipients'),
      server.from('weekly_sends').select('user_id').eq('week_start', week),
    ])
    if (sends.error) throw sends.error
    const picked = new Set(chosen.map((row) => row.user_id))
    const done = new Set(sends.data.map((row) => row.user_id))
    const receivers = people.filter(
      (person) =>
        person.active && person.email && (person.role === 'admin' || picked.has(person.id)) && !done.has(person.id),
    )
    if (receivers.length === 0) return reply({ sent: 0, failed: 0 })

    // 3. The report, made once for everyone from the same code as the app
    const appUrl = setting('APP_URLS').split(',')[0].trim()
    const user = setting('SMTP_USER')
    const password = setting('SMTP_PASSWORD')
    const [
      expenses,
      purchases,
      logistics,
      assignments,
      client_payments,
      subscriptions,
      event_profit,
      settings,
      regular,
      bold,
      logo,
    ] = await Promise.all([
      loadAll('expenses'),
      loadAll('purchases'),
      loadAll('logistics'),
      loadAll('assignments'),
      loadAll('client_payments'),
      loadAll('subscriptions'),
      loadAll<EventProfit>('event_profit', 'event_id'),
      loadAll<Settings>('settings'),
      asBase64(`${appUrl}/fonts/report-Regular.ttf`),
      asBase64(`${appUrl}/fonts/report-Bold.ttf`),
      asBase64(`${appUrl}/logo.jpg`),
    ])
    const report = weeklyReport(
      { expenses, purchases, logistics, assignments, client_payments, subscriptions, event_profit },
      now,
      {
        settings: settings[0] ?? null,
        nameOf: () => undefined,
      },
    )
    const filename = pdfName(report)
    const content = new Uint8Array(makePdf(report, { regular, bold, logo }).output('arraybuffer'))

    // 4. One email each, so nobody sees the other addresses
    const port = Number(Deno.env.get('SMTP_PORT') ?? 465)
    const mail = nodemailer.createTransport({
      host: Deno.env.get('SMTP_HOST') ?? 'smtp.gmail.com',
      port,
      secure: true,
      // Google shows its app passwords with spaces, which are not part of them.
      auth: { user, pass: password.replaceAll(' ', '') },
    })
    let sent = 0
    let failed = 0
    for (const person of receivers) {
      // Claimed first: if two calls overlap, only one of them can write this line.
      const { error: claimed } = await server.from('weekly_sends').insert({ week_start: week, user_id: person.id })
      if (claimed) {
        if (claimed.code !== '23505') throw claimed
        continue
      }
      try {
        await mail.sendMail({
          from: { name: 'Elora Media Tracker', address: user },
          to: person.email!,
          ...emailFor(report, person.full_name, appUrl, filename),
          attachments: [{ filename, content, contentType: 'application/pdf' }],
        })
        sent += 1
      } catch (problem) {
        failed += 1
        console.error('An email could not be sent:', (problem as Error).message)
        await server.from('weekly_sends').delete().eq('week_start', week).eq('user_id', person.id)
      }
    }
    return reply({ sent, failed }, failed ? 502 : 200)
  } catch (problem) {
    console.error('The weekly report failed:', (problem as Error).message)
    return reply({ error: 'The weekly report could not be sent.' }, 500)
  }
})
