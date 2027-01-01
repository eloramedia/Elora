// Reads a spreadsheet or a phone's contact file and checks it before anything is saved.
import Papa from 'papaparse'
import { showChoice } from './format.ts'
import { feelings, findSaved, foundThrough, type ContactPerson, type PersonDetails } from './people.ts'
import { readCountry, readPhone, showPhone } from './phone.ts'

export const MOST_PEOPLE = 5000

/** A file as plain rows under headings. A contact file becomes the same thing. */
export interface PeopleFile {
  headings: string[]
  rows: string[][]
  /** From a phone, where the list also holds family and friends. */
  fromPhone: boolean
}

export const columns = [
  {
    field: 'name',
    label: 'Name',
    words: ['name', 'full name', 'fullname', 'names', 'first name', 'firstname', 'given name'],
  },
  {
    field: 'surname',
    label: 'Last name, if it is separate',
    words: ['last name', 'surname', 'lastname', 'family name'],
  },
  {
    field: 'phone',
    label: 'Phone',
    words: [
      'phone',
      'phone number',
      'phone no',
      'mobile',
      'mobile number',
      'telephone',
      'tel',
      'number',
      'gsm',
      'contact',
      'phone 1 - value',
      'mobile phone',
    ],
  },
  { field: 'whatsapp', label: 'WhatsApp', words: ['whatsapp', 'whatsapp number', 'whatsapp no', 'phone 2 - value'] },
  {
    field: 'email',
    label: 'Email',
    words: ['email', 'e-mail', 'email address', 'mail', 'e-mail 1 - value', 'e-mail address'],
  },
  { field: 'country', label: 'Country', words: ['country', 'nation', 'address 1 - country'] },
  { field: 'city', label: 'City', words: ['city', 'town', 'location', 'state', 'address 1 - city'] },
  {
    field: 'found',
    label: 'How they found you',
    words: ['how they found you', 'found us through', 'how they found us', 'source'],
  },
  { field: 'books', label: 'Books', words: ['book', 'books', 'book title'] },
  { field: 'feelings', label: 'How they feel', words: ['how they feel', 'feels', 'feeling', 'feelings'] },
  { field: 'notes', label: 'Notes', words: ['note', 'notes', 'comment', 'comments', 'remarks', 'remark'] },
] as const

export type Field = (typeof columns)[number]['field']
/** Which column of the file holds each detail. -1 when it is not in the file. */
export type Mapping = Record<Field, number>

const plain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/[_*:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

export function guessColumns(headings: string[]): Mapping {
  const names = headings.map(plain)
  const taken = new Set<number>()
  return Object.fromEntries(
    columns.map(({ field, words }) => {
      const at = words.map((word) => names.indexOf(word)).find((index) => index >= 0 && !taken.has(index)) ?? -1
      if (at >= 0) taken.add(at)
      return [field, at]
    }),
  ) as Mapping
}

/* ---------- Contact files (.vcf) ---------- */

/** Old Android phones write names as =C3=A9 instead of é. */
function decodeQuoted(text: string): string {
  const bytes: number[] = []
  const encoder = new TextEncoder()
  for (let at = 0; at < text.length; at += 1) {
    const code =
      text[at] === '=' && /^[0-9A-F]{2}$/i.test(text.slice(at + 1, at + 3)) ? text.slice(at + 1, at + 3) : null
    if (code) {
      bytes.push(Number.parseInt(code, 16))
      at += 2
    } else bytes.push(...encoder.encode(text[at]))
  }
  return new TextDecoder().decode(new Uint8Array(bytes))
}

const unescape = (text: string) => text.replace(/\\n/gi, '\n').replace(/\\([,;:\\])/g, '$1')
/** Splits at ; but not where it is written as \; */
const partsOf = (text: string) => text.split(/(?<!\\);/).map((part) => unescape(part).trim())

const PHONE_HEADINGS = ['Name', 'Phone', 'WhatsApp', 'Email', 'Country', 'City', 'Notes']

export function readContacts(text: string): PeopleFile {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n')
  const rows: string[][] = []
  let card: {
    name: string
    parts: string
    phones: string[]
    email: string
    city: string
    country: string
    note: string
  } | null = null
  for (let at = 0; at < lines.length; at += 1) {
    let line = lines[at]
    if (/^BEGIN:VCARD/i.test(line))
      card = { name: '', parts: '', phones: [], email: '', city: '', country: '', note: '' }
    const colon = line.indexOf(':')
    if (!card || colon < 0) continue
    const [head, ...options] = line.slice(0, colon).split(';')
    const quoted = options.some((option) => /QUOTED-PRINTABLE/i.test(option))
    // A long quoted line goes on after a = at its end.
    while (quoted && line.endsWith('=') && at + 1 < lines.length) line = line.slice(0, -1) + lines[(at += 1)]
    const raw = line.slice(colon + 1)
    const value = quoted ? decodeQuoted(raw) : raw
    // iPhones put a group in front, such as item1.TEL
    switch (head.replace(/^.*\./, '').toUpperCase()) {
      case 'FN':
        card.name = unescape(value).trim()
        break
      case 'N': {
        const [last, first, middle] = partsOf(value)
        card.parts = [first, middle, last].filter(Boolean).join(' ')
        break
      }
      case 'TEL': {
        const phone = unescape(value).replace(/^tel:/i, '').trim()
        if (phone && !card.phones.includes(phone)) card.phones.push(phone)
        break
      }
      case 'EMAIL':
        card.email ||= unescape(value).trim()
        break
      case 'ADR': {
        const address = partsOf(value)
        card.city ||= address[3] ?? ''
        card.country ||= address[6] ?? ''
        break
      }
      case 'NOTE':
        card.note ||= unescape(value).trim()
        break
      case 'END':
        rows.push([
          card.name || card.parts,
          card.phones.join(' / '),
          '',
          card.email,
          card.country,
          card.city,
          card.note,
        ])
        card = null
        break
      default:
    }
  }
  return { headings: PHONE_HEADINGS, rows, fromPhone: true }
}

/* ---------- Any file ---------- */

/** Phones sometimes hand over a file without the end of its name, so its first letters tell what it is. */
async function kindOf(file: File): Promise<string> {
  const ending = /\.(\w+)$/.exec(file.name)?.[1].toLowerCase() ?? ''
  if (['xlsx', 'csv', 'vcf', 'txt', 'xls'].includes(ending)) return ending
  const start = await file.slice(0, 11).text()
  return start.startsWith('PK') ? 'xlsx' : /^BEGIN:VCARD/i.test(start) ? 'vcf' : ending
}

const asText = (cell: unknown): string => {
  if (cell === null || cell === undefined) return ''
  if (cell instanceof Date) return cell.toISOString().slice(0, 10)
  return String(cell).trim()
}

function fromRows(all: string[][]): PeopleFile | string {
  const rows = all.filter((row) => row.some(Boolean))
  if (rows.length < 2)
    return 'This file has no people in it. The first line must hold headings, such as Name and Phone.'
  return { headings: rows[0], rows: rows.slice(1), fromPhone: false }
}

/** Gives back a message when the file cannot be used. */
export async function readPeopleFile(file: File): Promise<PeopleFile | string> {
  const kind = await kindOf(file)
  let result: PeopleFile | string
  if (kind === 'vcf') result = readContacts(await file.text())
  else if (kind === 'xlsx') {
    const { readSheet } = await import('read-excel-file/universal-single-thread')
    result = fromRows((await readSheet(file)).map((row) => row.map(asText)))
  } else if (kind === 'csv' || kind === 'txt') {
    const { data } = Papa.parse<string[]>((await file.text()).replace(/^\uFEFF/, ''), { skipEmptyLines: true })
    result = fromRows(data.map((row) => row.map(asText)))
  } else if (kind === 'xls') {
    return 'This is an old kind of Excel file. In Excel, choose Save as, pick Excel Workbook (.xlsx), then try again.'
  } else return 'Choose a spreadsheet (.xlsx or .csv) or a contact file from a phone (.vcf).'
  if (typeof result === 'string') return result
  if (result.rows.length === 0) return 'This file has no people in it.'
  if (result.rows.length > MOST_PEOPLE) return 'This file has more than 5,000 people. Split it into smaller files.'
  return result
}

export interface Checked {
  id: string
  person: PersonDetails
  /** "Already saved as Ada Obi", or what is wrong. Empty for someone new. */
  remark: string | null
  /** Cannot be saved, because there is no name. */
  impossible: boolean
}

export function checkPeople(
  file: PeopleFile,
  mapping: Mapping,
  country: string,
  eventId: string,
  saved: ContactPerson[],
): Checked[] {
  const savedAs = findSaved(saved)
  const seen = new Set<string>()
  return file.rows.map((row, index) => {
    const cell = (field: Field) => (mapping[field] < 0 ? '' : (row[mapping[field]] ?? ''))
    const given = readCountry(cell('country'))
    const extra: string[] = []
    const numbersIn = (text: string) => {
      const found: { number: string; country: string | null }[] = []
      for (const part of text.split(/\s*(?:[/;,|\n]|:::)\s*/).filter(Boolean)) {
        // Someone who lives abroad may still have a number from home.
        const local = readPhone(part, given ?? country)
        const home = local?.sure ? null : readPhone(part, country)
        const phone = home?.sure ? home : local
        if (!phone) extra.push(`Number as written: ${part}`)
        else if (!found.some((each) => each.number === phone.number)) found.push(phone)
      }
      return found
    }
    const phones = numbersIn(cell('phone'))
    const whatsapps = numbersIn(cell('whatsapp'))
    for (const other of [...phones.slice(1), ...whatsapps.slice(1)])
      extra.push(`Other number: ${showPhone(other.number)}`)
    const email = cell('email').split(/[\s;,]+/)[0]
    const goodEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : ''
    if (email && !goodEmail) extra.push(`Email as written: ${cell('email')}`)
    if (cell('country') && !given) extra.push(`Country as written: ${cell('country')}`)

    const found = foundThrough.find((each) => plain(showChoice(each)) === plain(cell('found'))) ?? null
    if (cell('found') && !found) extra.push(`How they found you: ${cell('found')}`)
    const felt = cell('feelings')
      .split(/\s*[,;/\n]\s*/)
      .filter(Boolean)
    const known = feelings.filter((each) => felt.some((word) => plain(word) === each))
    const other = felt.filter((word) => !feelings.includes(plain(word)))
    if (other.length > 0) extra.push(`How they feel: ${other.join(', ')}`)

    const phone = phones[0]?.number ?? null
    const person: PersonDetails = {
      full_name: [cell('name'), cell('surname')].filter(Boolean).join(' ').slice(0, 120),
      phone,
      // Without a number of its own, WhatsApp is taken to be the same as the phone.
      whatsapp: whatsapps[0]?.number ?? phone,
      email: goodEmail || null,
      country: given ?? phones[0]?.country ?? whatsapps[0]?.country ?? null,
      city: cell('city').slice(0, 120) || null,
      found_through: found,
      event_ids: eventId ? [eventId] : [],
      books: [
        ...new Set(
          cell('books')
            .split(/\s*[;\n]\s*/)
            .filter(Boolean),
        ),
      ].slice(0, 50),
      feelings: known,
      notes: [cell('notes'), ...extra].filter(Boolean).join('\n').slice(0, 5000) || null,
    }
    const keys = [person.phone, person.whatsapp, person.email?.toLowerCase()].filter((key): key is string =>
      Boolean(key),
    )
    const twin = savedAs(person)
    const repeated = keys.some((key) => seen.has(key))
    for (const key of keys) seen.add(key)
    const impossible = !person.full_name
    return {
      id: `${index}`,
      person,
      impossible,
      remark: impossible
        ? 'No name, so this line is left out'
        : twin
          ? `Already saved as ${twin.full_name}`
          : repeated
            ? 'In this file more than once'
            : extra.some((line) => line.startsWith('Number as written'))
              ? 'Phone number not clear. It is kept in the notes'
              : null,
    }
  })
}
