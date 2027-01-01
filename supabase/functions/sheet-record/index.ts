// Supabase Edge Function: sheet-record
// Gives the admin's Google Sheet its rows, as CSV, when the formula in the sheet asks for them. It can only read.
// Turn OFF "Verify JWT": Google Sheets cannot log in, so the database checks the key in the address itself.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { parsePhoneNumberFromString } from 'npm:libphonenumber-js@1.13.19/min'

const PARTS = ['everything', 'events', 'payments', 'spending', 'jobs', 'videos', 'people']

type Cell = string | number | null

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`The secret ${name} is missing`)
  return value
}

const weekday = new Intl.DateTimeFormat('en', { weekday: 'short', timeZone: 'UTC' })
const countryNames = new Intl.DisplayNames('en', { type: 'region' })

/** Writes phone numbers and countries the way people read them. With spaces, a sheet keeps the + in front. */
function readable([name, phone, whatsapp, email, country, ...rest]: Cell[]): Cell[] {
  const number = (cell: Cell) => cell && (parsePhoneNumberFromString(String(cell))?.formatInternational() ?? cell)
  const place = country && (countryNames.of(String(country)) ?? country)
  return [name, number(phone), number(whatsapp), email, place, ...rest]
}

// Newer projects have the *_KEYS version, a JSON list of named keys.
function serverKey(): string {
  const many = Deno.env.get('SUPABASE_SECRET_KEYS')
  return (many && JSON.parse(many)['default']) || setting('SUPABASE_SERVICE_ROLE_KEY')
}

function csvCell(value: Cell): string {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  // A sheet turns a bare date into a number such as 46388. With the weekday behind it, it stays readable and still sorts.
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return `${value} (${weekday.format(new Date(value))})`
  // Text that starts like a formula must stay text.
  const text = /^[=+\-@\t\r]/.test(value) && !/^\+\d+ [\d -]+$/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

const csv = (rows: Cell[][]) =>
  new Response(rows.map((row) => row.map(csvCell).join(',')).join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
  })

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response('Not allowed.', { status: 405 })
  const asked = new URL(req.url).searchParams
  const part = asked.get('part') ?? 'everything'
  // Written as a normal answer, because Google Sheets shows only "#N/A" for an error.
  if (!PARTS.includes(part)) return csv([['This formula is not complete. Copy it again from the Elora app.']])
  try {
    const server = createClient(setting('SUPABASE_URL'), serverKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const key = asked.get('key') ?? ''
    // People have a key of their own, so the finance sheet can never show them.
    const { data, error } = await (part === 'people'
      ? server.rpc('read_people_sheet', { sheet_token: key })
      : server.rpc('read_sheet', { sheet_token: key, part }))
    if (error) throw error
    if (!data)
      return csv([['This sheet is disconnected. Copy a new formula from the Google Sheet page in the Elora app.']])
    const [headings, ...rows] = data as Cell[][]
    return csv([headings, ...(part === 'people' ? rows.map(readable) : rows)])
  } catch (problem) {
    console.error('The sheet could not be filled:', (problem as Error).message)
    return new Response('The rows could not be read. Try again later.', { status: 500 })
  }
})
