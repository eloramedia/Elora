// Checks a spreadsheet before anything is saved. Nothing here touches the screen or the database.
import { isValid, parseISO } from 'date-fns'
import Papa from 'papaparse'
import type { Row } from './types.ts'
import { fieldOf, findTable } from './tables.ts'

export const MOST_ROWS = 2000

export type ImportKind = 'expenses' | 'video_metrics'

export interface CheckedRow {
  /** The id the entry gets when it is saved. */
  id: string
  /** The line in the file, counting the headings as line 1. */
  line: number
  /** What the file says, for showing on screen. */
  date: string
  title: string
  /** The amount, or the views. */
  amount: string
  problems: string[]
  /** Ready to save. Empty when there are problems. */
  values: Record<string, string | number | null> | null
}

export interface ImportNames {
  people: { id: string; email: string | null; active: boolean }[]
  events: { id: string; title: string; name?: string }[]
  videos: { id: string; title: string }[]
}

const COUNTS = ['views', 'likes', 'comments', 'shares'] as const

export const templates: Record<ImportKind, { columns: string[]; example: string[] }> = {
  expenses: {
    columns: ['date', 'category', 'amount', 'paid_by_email', 'event_title', 'notes'],
    example: ['2026-12-01', 'transport', '5000', '', '', 'Uber to venue'],
  },
  video_metrics: {
    columns: ['video_title', 'platform', 'video_url', ...COUNTS, 'date_checked'],
    example: ['Wedding highlight', 'TikTok', '', '12000', '800', '45', '30', '2026-12-10'],
  },
}

const optional = new Set(['paid_by_email', 'event_title', 'notes', 'video_url', 'likes', 'comments', 'shares', 'views'])
const tidy = (text: string) => text.trim().toLowerCase()

/** A date such as 2026-12-01 that is really on the calendar. */
function dateProblem(text: string): string | null {
  if (!text) return 'Date is missing'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return 'Date must look like 2026-12-01'
  return isValid(parseISO(text)) ? null : 'Date is not a real date'
}

/** The one row with this title, alone or with its client in front, or what is wrong. */
function findOne<T extends { title: string; name?: string }>(list: T[], title: string, what: string): T | string {
  const found = list.filter((item) => [item.title, item.name ?? item.title].some((name) => tidy(name) === tidy(title)))
  if (found.length === 1) return found[0]
  return found.length === 0 ? `No ${what} is called “${title}”` : `More than one ${what} is called “${title}”`
}

function checkExpense(cells: Record<string, string>, names: ImportNames) {
  const problems: string[] = []
  const wrongDate = dateProblem(cells.date)
  if (wrongDate) problems.push(wrongDate)

  const category = fieldOf(findTable('expenses')!, 'category').choices!.find((each) => each === tidy(cells.category))
  if (!category)
    problems.push(cells.category ? `Category “${cells.category}” is not in the list` : 'Category is missing')

  const digits = cells.amount.replace(/GH₵|[₦$£€₵,\s]/g, '')
  const field = fieldOf(findTable('expenses')!, 'amount')
  if (!digits) problems.push('Amount is missing')
  else if (!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(digits)) {
    problems.push(`Amount “${cells.amount}” must be a number that is 0 or more, with at most 2 decimals`)
  } else if (Number(digits) > field.max!) problems.push('Amount is too large')

  const person = names.people.find((each) => each.active && tidy(each.email ?? '') === tidy(cells.paid_by_email))
  if (cells.paid_by_email && !person) problems.push(`“${cells.paid_by_email}” is not a team member`)

  const event = cells.event_title ? findOne(names.events, cells.event_title, 'event') : null
  if (typeof event === 'string') problems.push(event)
  else {
    return {
      problems,
      values: {
        date: cells.date,
        category: category ?? '',
        amount: Number(digits),
        paid_by: cells.paid_by_email ? (person?.id ?? null) : null,
        event_id: event?.id ?? null,
        notes: cells.notes || null,
      },
    }
  }
  return { problems, values: null }
}

function checkMetric(cells: Record<string, string>, names: ImportNames) {
  const problems: string[] = []
  const video = cells.video_title ? findOne(names.videos, cells.video_title, 'video') : 'Video title is missing'
  if (typeof video === 'string') problems.push(video)

  const table = findTable('video_metrics')!
  const platform = fieldOf(table, 'platform').choices!.find((each) => tidy(each) === tidy(cells.platform))
  if (!platform)
    problems.push(cells.platform ? `Platform “${cells.platform}” is not in the list` : 'Platform is missing')

  if (cells.video_url && !(/^https?:\/\//i.test(cells.video_url) && URL.canParse(cells.video_url))) {
    problems.push('Video link must start with http:// or https://')
  }
  const counts = COUNTS.map((name) => {
    const digits = cells[name].replace(/[,\s]/g, '')
    if (!/^\d*$/.test(digits)) problems.push(`${name[0].toUpperCase()}${name.slice(1)} must be a whole number`)
    else if (Number(digits) > fieldOf(table, name).max!)
      problems.push(`${name[0].toUpperCase()}${name.slice(1)} is too large`)
    return [name, Number(digits)]
  })
  const wrongDate = dateProblem(cells.date_checked)
  if (wrongDate) problems.push(wrongDate)
  return {
    problems,
    values: {
      record_id: typeof video === 'string' ? '' : video.id,
      platform: platform ?? '',
      video_url: cells.video_url || null,
      ...Object.fromEntries(counts),
      date_checked: cells.date_checked,
    } as Row,
  }
}

/** Reads and checks a file. Gives back a message when the file as a whole cannot be used. */
export function checkFile(text: string, kind: ImportKind, names: ImportNames): CheckedRow[] | string {
  // Nothing is skipped here, so the line numbers match the spreadsheet.
  const { data } = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: false })
  const [heads = [], ...lines] = data
  const headings = heads.map(tidy)
  const { columns } = templates[kind]
  const missing = columns.filter((column) => !optional.has(column) && !headings.includes(column))
  if (missing.length > 0) {
    return `The first line must hold the column names. Missing: ${missing.join(', ')}. Use the template to be sure.`
  }
  const filled = lines
    .map((cells, index) => ({ cells, line: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim()))
  if (filled.length === 0) return 'This file has no rows under the column names.'
  if (filled.length > MOST_ROWS) return 'This file has more than 2,000 rows. Split it into smaller files.'

  return filled.map(({ cells: row, line }) => {
    const cells = Object.fromEntries(columns.map((column) => [column, (row[headings.indexOf(column)] ?? '').trim()]))
    const { problems, values } = kind === 'expenses' ? checkExpense(cells, names) : checkMetric(cells, names)
    if (row.length > headings.length && row.slice(headings.length).some((cell) => cell.trim())) {
      problems.push('This row has more cells than there are columns. Put text that has a comma in quotes')
    }
    return {
      id: crypto.randomUUID(),
      line,
      date: kind === 'expenses' ? cells.date : cells.date_checked,
      title: kind === 'expenses' ? cells.category : cells.video_title,
      amount: kind === 'expenses' ? cells.amount : cells.views || '0',
      problems,
      values: problems.length === 0 ? values : null,
    }
  })
}
