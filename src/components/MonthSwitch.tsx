import { addMonths, format } from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from './ui.tsx'

/** A large month with a button on each side. */
export default function MonthSwitch({ month, onChange }: { month: Date; onChange: (month: Date) => void }) {
  return (
    <div className="flex items-center gap-3">
      <IconButton label="Previous month" onClick={() => onChange(addMonths(month, -1))}>
        <ChevronLeft aria-hidden className="size-5" />
      </IconButton>
      <p aria-live="polite" className="min-w-14 text-left">
        <span className="block text-xs leading-none font-extrabold">{format(month, 'yyyy')}</span>
        <span aria-hidden className="block text-3xl leading-tight font-extrabold tracking-tight">
          {format(month, 'MMM')}
        </span>
        <span className="sr-only">{format(month, 'MMMM')}</span>
      </p>
      <IconButton label="Next month" onClick={() => onChange(addMonths(month, 1))}>
        <ChevronRight aria-hidden className="size-5" />
      </IconButton>
    </div>
  )
}
