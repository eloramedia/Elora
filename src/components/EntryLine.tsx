import type { ReactNode } from 'react'
import { IconBadge, StatusLabel } from './ui.tsx'

interface Props {
  /** An icon, or the first letter of a name. */
  badge: ReactNode
  tint?: 'red' | 'blue'
  title: ReactNode
  line?: ReactNode
  amount?: ReactNode
  status?: string
}

/** The one-line look of an entry on phones: badge, title, small print, amount and status. */
export default function EntryLine({ badge, tint = 'red', title, line, amount, status }: Props) {
  return (
    <span className="flex w-full items-center gap-3 text-left">
      <IconBadge tint={tint} large>
        {badge}
      </IconBadge>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold break-words">{title}</span>
        {line && <span className="mt-0.5 line-clamp-2 text-sm break-words text-muted dark:text-blue-200">{line}</span>}
      </span>
      {(amount || status) && (
        <span className="flex shrink-0 flex-col items-end gap-1">
          {amount && <span className="text-[0.9375rem] font-extrabold tabular-nums">{amount}</span>}
          {status && <StatusLabel status={status} />}
        </span>
      )}
    </span>
  )
}
