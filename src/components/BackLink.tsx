import { ArrowLeft } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Props {
  to: string
  label: string
  /** Runs on the way, for a step back inside the same page. Stop the event to go there later. */
  onClick?: (event: MouseEvent) => void
  children?: ReactNode
}

/** A round arrow on phones, with room for a button beside it, and a worded link on computers. */
export default function BackLink({ to, label, onClick, children }: Props) {
  return (
    <>
      <div className="mb-5 flex min-h-12 items-center justify-between gap-3 md:hidden print:hidden">
        <Link
          to={to}
          onClick={onClick}
          aria-label={label}
          className="tap inline-flex size-10 items-center justify-center rounded-full ring-1 ring-blue-100 ring-inset dark:ring-blue-900"
        >
          <ArrowLeft aria-hidden className="size-5" />
        </Link>
        {children}
      </div>
      <Link
        to={to}
        onClick={onClick}
        className="mb-1 hidden min-h-11 items-center gap-2 text-sm font-medium text-blue-700 md:inline-flex dark:text-blue-300 print:hidden"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {label}
      </Link>
    </>
  )
}
