// The full backup: every record in one Excel file, with a sheet for each kind.
import { parseISO } from 'date-fns'
import writeExcelFile, { type SheetData } from 'write-excel-file/universal-single-thread'
import { saveFile } from './files.ts'
import { eventName, roleName, showChoice, today } from './format.ts'
import { methodNames, type Method } from './people.ts'
import { countryName } from './phone.ts'
import { supabase } from './supabase.ts'
import { tables, type Field } from './tables.ts'
import type { Profile } from './types.ts'

type Entry = Record<string, unknown> & { id: string }
type Backup = Record<string, Entry[]>
type Kind = Field['kind'] | 'moment'

interface Column {
  label: string
  kind?: Kind
  value: (row: Entry) => unknown
}

const DAY = 'dd mmm yyyy'
const MOMENT = 'dd mmm yyyy hh:mm'
const WIDTHS: Partial<Record<Kind, number>> = { longText: 40, text: 24, event: 32, video: 26, person: 22, client: 24 }
// The most that Excel takes in one cell.
const LONGEST = 32_767

/** Excel has no time zones, so a moment is written the way this person's clock shows it. */
function moment(value: string): Date {
  const date = parseISO(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
}

function cellOf(value: unknown, kind?: Kind) {
  if (value === null || value === undefined || value === '') return null
  if (kind === 'date') return { value: new Date(`${String(value)}T00:00:00Z`), type: Date, format: DAY }
  if (kind === 'moment') return { value: moment(String(value)), type: Date, format: MOMENT }
  if (kind === 'money') return { value: Number(value), type: Number, format: '#,##0.00' }
  if (kind === 'decimal' || kind === 'count') return { value: Number(value), type: Number }
  // Always written as text, so nothing that someone typed can run as a formula.
  return { value: String(value).slice(0, LONGEST), type: String, wrap: kind === 'longText' }
}

const heading = (label: string) => ({
  value: label,
  type: String,
  fontWeight: 'bold' as const,
  backgroundColor: '#E3EBFF',
})

function sheetOf(name: string, columns: Column[], rows: Entry[]) {
  return {
    sheet: name,
    stickyRowsCount: 1,
    columns: columns.map(({ label, kind }) => ({ width: Math.max(WIDTHS[kind ?? 'text'] ?? 16, label.length + 2) })),
    data: [
      columns.map(({ label }) => heading(label)),
      ...rows.map((row) => columns.map(({ kind, value }) => cellOf(value(row), kind))),
    ] as SheetData,
  }
}

/** Downloads the file, and gives back how many records are in it. */
export async function saveBackup(): Promise<number> {
  const { data, error } = await supabase().rpc('full_backup')
  if (error) throw error
  const all = data as Backup

  const names = (rows: Entry[], name: (row: Entry) => unknown) => new Map(rows.map((row) => [row.id, name(row)]))
  const people = names(all.profiles, (row) => row.full_name || row.email)
  const clients = names(all.clients, (row) => row.name)
  const events = names(all.events, (row) => eventName(String(row.title), clients.get(String(row.client_id)) as string))
  const videos = names(all.records, (row) => row.title)
  const persons = names(all.people, (row) => row.full_name)
  const nameIn = { person: people, client: clients, event: events, video: videos }

  const last: Column[] = [
    { label: 'Added by', kind: 'person', value: (row) => people.get(String(row.created_by)) },
    { label: 'Added on', kind: 'moment', value: (row) => row.created_at },
    { label: 'ID', value: (row) => row.id },
  ]
  const fromField = ({ name, label, kind }: Field): Column => ({
    label,
    kind,
    value: (row) => {
      const value = row[name]
      if (value === null || value === undefined) return null
      if (kind === 'person' || kind === 'client' || kind === 'event' || kind === 'video')
        return nameIn[kind].get(String(value))
      return kind === 'choice' || kind === 'status' ? showChoice(String(value)) : value
    },
  })
  const list = (name: string) => (row: Entry) => (row[name] as string[]).join('; ')

  const sheets: [string, Column[], Entry[]][] = [
    ...tables.map(({ name, title, fields }): [string, Column[], Entry[]] => [
      title,
      [...fields.map(fromField), ...last],
      all[name],
    ]),
    [
      'People',
      [
        { label: 'Name', value: (row) => row.full_name },
        { label: 'Phone', value: (row) => row.phone },
        { label: 'WhatsApp', value: (row) => row.whatsapp },
        { label: 'Email', value: (row) => row.email },
        { label: 'Country', value: (row) => countryName(row.country as string | null) },
        { label: 'City', value: (row) => row.city },
        { label: 'How they found you', value: (row) => row.found_through && showChoice(String(row.found_through)) },
        {
          label: 'Events',
          kind: 'longText',
          value: (row) =>
            (row.event_ids as string[])
              .map((id) => events.get(id))
              .filter(Boolean)
              .join('; '),
        },
        { label: 'Books', kind: 'longText', value: list('books') },
        { label: 'How they feel', value: (row) => (row.feelings as string[]).map(showChoice).join('; ') },
        { label: 'Notes', kind: 'longText', value: (row) => row.notes },
        { label: 'Last contacted', kind: 'moment', value: (row) => row.last_contacted_at },
        { label: 'Contact again on', kind: 'date', value: (row) => row.follow_up_on },
        ...last,
      ],
      all.people,
    ],
    [
      'Contact history',
      [
        { label: 'Person', value: (row) => persons.get(String(row.person_id)) },
        { label: 'How', value: (row) => methodNames[row.method as Method] },
        { label: 'When', kind: 'moment', value: (row) => row.contacted_at },
        { label: 'What was said', kind: 'longText', value: (row) => row.note },
        ...last,
      ],
      all.people_contacts,
    ],
    [
      'Team',
      [
        { label: 'Name', value: (row) => row.full_name },
        { label: 'Email', value: (row) => row.email },
        { label: 'Role', value: (row) => roleName(row as unknown as Profile) },
        { label: 'Access', value: (row) => (row.active ? 'On' : 'Off') },
        ...last.slice(1),
      ],
      all.profiles,
    ],
  ]

  const about = {
    sheet: 'About',
    columns: [{ width: 28 }, { width: 24 }],
    data: [
      [heading('Elora Media full backup'), heading('')],
      [cellOf('Made on'), cellOf(new Date().toISOString(), 'moment')],
      [],
      [heading('Sheet'), heading('Records')],
      ...sheets.map(([name, , rows]) => [cellOf(name), cellOf(rows.length, 'count')]),
    ] as SheetData,
  }
  const file = await writeExcelFile([about, ...sheets.map((sheet) => sheetOf(...sheet))]).toBlob()
  saveFile(`elora-backup-${today()}.xlsx`, file)
  return sheets.reduce((sum, [, , rows]) => sum + rows.length, 0)
}
