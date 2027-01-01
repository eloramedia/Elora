import { Download, Upload } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import BackLink from '../components/BackLink.tsx'
import Segments from '../components/Segments.tsx'
import { Button, ErrorBox, Loading, Notice, PageHeader, Stat, StatusLabel, Table } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { saveFile } from '../lib/files.ts'
import { showChoice, showCount, showDate, showMoney } from '../lib/format.ts'
import { checkFile, templates, type CheckedRow, type ImportKind } from '../lib/importRows.ts'
import { useLookups } from '../lib/lookups.tsx'
import { friendlyError, supabase } from '../lib/supabase.ts'

const GROUP = 500
const STEP = 100
const FILE_MAX = 5 * 1024 * 1024

const rowsInWords = (count: number) => `${showCount(count)} ${count === 1 ? 'row' : 'rows'}`

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-extrabold text-blue-700 dark:bg-blue-900 dark:text-blue-100"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-3 pt-1.5">
        <h2 className="font-bold">{title}</h2>
        {children}
      </div>
    </li>
  )
}

/** Excel on some computers saves in an older encoding, where ₦ and accents would turn into odd signs. */
function decode(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

export default function ImportCsv() {
  const { user, settings } = useAuth()
  const lookups = useLookups()
  const input = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<ImportKind>('expenses')
  const [file, setFile] = useState<{ name: string; rows: CheckedRow[] } | null>(null)
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [limit, setLimit] = useState(STEP)

  const good = file?.rows.filter((row) => row.values) ?? []
  const bad = (file?.rows.length ?? 0) - good.length

  function download() {
    const { columns, example } = templates[kind]
    const text = `\uFEFF${columns.join(',')}\r\n${example.join(',')}\r\n`
    saveFile(`elora-${kind.replace('_', '-')}-template.csv`, new Blob([text], { type: 'text/csv;charset=utf-8' }))
  }

  async function read(chosen: File | undefined) {
    if (!chosen) return
    setSaved(null)
    setProblem(null)
    setBusy('reading')
    try {
      if (!/\.csv$/i.test(chosen.name)) throw new Error('Choose a file that ends in .csv.')
      if (chosen.size > FILE_MAX) throw new Error('This file is larger than 5 MB. Split it into smaller files.')
      const text = decode(await chosen.arrayBuffer())
      if (text === null) throw new Error('This file is not saved as UTF-8. In Excel, use File, Save As, “CSV UTF-8”.')
      // The newest names, because an event or video may have been added a moment ago.
      const names = await lookups.refresh()
      const rows = checkFile(text, kind, names)
      if (typeof rows === 'string') throw new Error(rows)
      setFile({ name: chosen.name, rows })
      setLimit(STEP)
      window.scrollTo({ top: 0 })
    } catch (failure) {
      setProblem(failure instanceof Error && failure.constructor === Error ? failure.message : friendlyError(failure))
    }
    setBusy(null)
    if (input.current) input.current.value = ''
  }

  async function save() {
    if (!file || !user) return
    setBusy('saving')
    setProblem(null)
    setSaved(null)
    let done = 0
    try {
      for (let at = 0; at < good.length; at += GROUP) {
        // Each row keeps its id, so trying again after a lost answer cannot save it twice.
        const group = good.slice(at, at + GROUP).map(({ id, values }) => ({ ...values, id, created_by: user.id }))
        const { error } = await supabase().from(kind).upsert(group, { ignoreDuplicates: true })
        if (error) throw error
        done += group.length
      }
      setSaved(`${rowsInWords(done)} imported.`)
    } catch (failure) {
      setProblem(
        `${done === 0 ? 'No rows were saved.' : `${rowsInWords(done)} saved.`} ${rowsInWords(good.length - done)} not saved yet, and still on this page. ${friendlyError(failure)}`,
      )
    }
    const savedRows = new Set(good.slice(0, done).map((row) => row.line))
    const left = file.rows.filter((row) => !savedRows.has(row.line))
    setFile(left.length > 0 ? { ...file, rows: left } : null)
    setBusy(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const messages = (
    <>
      {saved && <Notice>{saved}</Notice>}
      {problem && <ErrorBox>{problem}</ErrorBox>}
    </>
  )
  const close = () => {
    setFile(null)
    setProblem(null)
    setSaved(null)
  }

  if (file) {
    const date = (row: CheckedRow) => (row.values ? showDate(row.date) : row.date || 'No date')
    const title = (row: CheckedRow) => (row.values?.category ? showChoice(String(row.values.category)) : row.title)
    const amount = (row: CheckedRow) => {
      if (!row.values) return row.amount
      return kind === 'expenses'
        ? showMoney(Number(row.values.amount), settings)
        : `${showCount(Number(row.values.views))} views`
    }
    const problems = (row: CheckedRow) => (
      <ul className="font-semibold text-brand-700 dark:text-brand-300">
        {row.problems.map((each) => (
          <li key={each}>{each}</li>
        ))}
      </ul>
    )
    return (
      <>
        <div>
          <BackLink to="/import" label="Import CSV" onClick={close} />
          <PageHeader title="Check your rows" subtitle={file.name} />
        </div>
        {messages}
        <div className="grid max-w-xl grid-cols-2 gap-2.5">
          <Stat tint="blue" title="Ready to import" value={showCount(good.length)} />
          <Stat tint={bad > 0 ? 'red' : undefined} title="With problems" value={showCount(bad)} />
        </div>
        <div className="flex flex-wrap gap-2.5">
          {good.length > 0 && (
            <Button busy={busy === 'saving'} onClick={() => void save()} className="w-full sm:w-auto">
              Import {rowsInWords(good.length)}
            </Button>
          )}
          <Button variant="secondary" disabled={busy !== null} onClick={close} className="w-full sm:w-auto">
            Choose another file
          </Button>
        </div>
        <Table
          caption="Rows in the file"
          rows={file.rows.slice(0, limit)}
          rowKey={(row) => String(row.line)}
          columns={[
            { header: 'Line', cell: (row) => row.line },
            { header: 'Date', cell: (row) => <span className="whitespace-nowrap">{date(row)}</span> },
            { header: kind === 'expenses' ? 'Category' : 'Video', cell: title },
            { header: kind === 'expenses' ? 'Amount' : 'Views', numeric: true, cell: amount },
            { header: 'Result', cell: (row) => (row.values ? <StatusLabel status="OK" /> : problems(row)) },
          ]}
          phoneRow={(row) => (
            <div className="flex items-start gap-3 py-3.5">
              <span className="w-15 shrink-0 text-sm text-muted dark:text-blue-200">Line {row.line}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{[date(row), title(row)].filter(Boolean).join(' · ')}</p>
                <p className="text-sm break-words text-muted tabular-nums dark:text-blue-200">{amount(row)}</p>
                {!row.values && <div className="mt-1 text-sm break-words">{problems(row)}</div>}
              </div>
              <StatusLabel status={row.values ? 'OK' : 'Problem'} />
            </div>
          )}
        />
        {file.rows.length > limit && (
          <div className="flex justify-center">
            <Button variant="secondary" onClick={() => setLimit(limit + STEP)}>
              Show more
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <>
      <PageHeader title="Import CSV" subtitle="Add many expenses or video metrics at once from a spreadsheet" />
      {messages}
      <ol className="max-w-xl space-y-8">
        <Step number={1} title="Choose what to add">
          <Segments
            label="What to add"
            value={kind}
            onChange={(next) => setKind(next as ImportKind)}
            options={[
              { value: 'expenses', label: 'Expenses' },
              { value: 'video_metrics', label: 'Video metrics' },
            ]}
          />
        </Step>
        <Step number={2} title="Download the template and fill it in">
          <Button
            variant="secondary"
            icon={<Download aria-hidden className="size-5" />}
            onClick={download}
            className="w-full"
          >
            Download template
          </Button>
        </Step>
        <Step number={3} title="Choose your file">
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            tabIndex={-1}
            aria-hidden
            className="hidden"
            onChange={(event) => void read(event.target.files?.[0])}
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => input.current?.click()}
            className="flex min-h-32 w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-blue-300 font-bold text-blue-700 transition-colors hover:bg-blue-50 dark:border-blue-700 dark:text-blue-200 dark:hover:bg-blue-950"
          >
            {busy === 'reading' ? (
              <Loading />
            ) : (
              <>
                <Upload aria-hidden className="size-7" />
                Choose CSV file
              </>
            )}
          </button>
          <p className="text-sm text-muted dark:text-blue-200">In Excel, use File, Save As, “CSV UTF-8”.</p>
        </Step>
      </ol>
    </>
  )
}
