import { useState } from 'react'
import { useAuth } from '../lib/auth.tsx'
import { MISSING, showChoice, showCount, showDates, showMoney } from '../lib/format.ts'
import type { LinkKind, Lookups } from '../lib/lookups.tsx'
import { openReceipt } from '../lib/receipts.ts'
import { isShown, type Field } from '../lib/tables.ts'
import type { Row, Settings } from '../lib/types.ts'
import { StatusLabel } from './ui.tsx'

const linkLook =
  'inline-flex min-h-11 items-center font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300'

/** A field in words, or null when it is empty. Search looks through the same words. */
export function cellText(
  field: Pick<Field, 'name' | 'kind' | 'unit' | 'onlyWhen' | 'until'>,
  row: Row,
  lookups: Lookups,
  settings: Settings | null,
): string | null {
  const value = row[field.name]
  if (value === null || value === undefined || value === '') return null
  // The activity log shows only what changed, so the other field can be missing there.
  if (field.onlyWhen && row[field.onlyWhen.field] && !isShown(field, row)) return field.onlyWhen.otherwise ?? null
  switch (field.kind) {
    case 'date':
      return showDates(String(value), field.until && row[field.until])
    case 'money':
      return showMoney(Number(value), settings)
    case 'count':
    case 'decimal':
      return showCount(Number(value)) + (field.unit ? ` ${field.unit}` : '')
    case 'choice':
    case 'status':
      return showChoice(String(value))
    case 'person':
    case 'event':
    case 'client':
    case 'video':
      return lookups.nameOf(field.kind satisfies LinkKind, String(value)) ?? null
    default:
      return String(value)
  }
}

function ReceiptLink({ path, onProblem }: { path: string; onProblem: (message: string | null) => void }) {
  const { profile } = useAuth()
  const [busy, setBusy] = useState(false)
  if (profile?.role === 'viewer') return 'Yes'
  return (
    <button
      type="button"
      disabled={busy}
      className={linkLook}
      onClick={async () => {
        setBusy(true)
        onProblem(await openReceipt(path))
        setBusy(false)
      }}
    >
      View
    </button>
  )
}

interface CellValueProps {
  field: Field
  row: Row
  lookups: Lookups
  onProblem: (message: string | null) => void
}

export default function CellValue({ field, row, lookups, onProblem }: CellValueProps) {
  const { settings } = useAuth()
  const text = cellText(field, row, lookups, settings)
  if (text === null) return MISSING
  if (field.kind === 'status') return <StatusLabel status={String(row[field.name])} />
  if (field.kind === 'receipt') return <ReceiptLink path={text} onProblem={onProblem} />
  // A long note stays on a few lines, so one row cannot fill the screen.
  if (field.kind === 'longText') return <span className="line-clamp-3 max-w-xs break-words">{text}</span>
  return <span className="break-words">{text}</span>
}
