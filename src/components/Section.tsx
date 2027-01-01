import type { ReactNode } from 'react'
import { Card } from './ui.tsx'

/** A titled card with a short note on the right, such as a count and total. */
export default function Section({
  title,
  aside,
  className = '',
  children,
}: {
  title: string
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <Card className={`min-w-0 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
        {aside && <p className="shrink-0 text-sm font-bold text-muted tabular-nums dark:text-blue-200">{aside}</p>}
      </div>
      {children}
    </Card>
  )
}
