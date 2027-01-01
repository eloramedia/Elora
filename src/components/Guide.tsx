import { Check, ChevronRight, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth.tsx'
import { checkSteps, isGuideHidden, markSeen, setGuideHidden, stepsFor } from '../lib/guide.ts'
import { friendlyError } from '../lib/supabase.ts'
import { Card, IconButton } from './ui.tsx'
import Waiting from './Waiting.tsx'

/** The steps for a new person, ticked off as they are done. On the dashboard it can be hidden. */
export default function Guide({ onDashboard = false }: { onDashboard?: boolean }) {
  const { user, profile } = useAuth()
  const [done, setDone] = useState<boolean[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [hidden, setHidden] = useState(() => onDashboard && isGuideHidden(user!))
  const role = profile!.role

  useEffect(() => {
    if (!user || hidden) return
    let current = true
    checkSteps(stepsFor(role), user)
      .then((found) => current && setDone(found))
      .catch((problem: unknown) => current && setError(friendlyError(problem)))
    return () => {
      current = false
    }
  }, [user, role, hidden, attempt])

  const steps = stepsFor(role)
  // The dashboard never waits for the guide, and drops it once everything is done.
  if (onDashboard && (hidden || !done || !done.includes(false))) return null
  if (!done) {
    return (
      <Waiting
        error={error}
        retry={() => {
          setError(null)
          setAttempt(attempt + 1)
        }}
      />
    )
  }

  const count = done.filter(Boolean).length
  const next = done.indexOf(false)
  return (
    <Card className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-extrabold tracking-tight">{next < 0 ? "You're all set" : 'Get started'}</h2>
          <p className="mt-1 text-sm text-muted dark:text-blue-200">
            {count} of {steps.length} done.
            {next >= 0 && ' Go in this order, and every form will have what it asks for.'}
          </p>
        </div>
        {onDashboard && (
          <IconButton
            label="Hide this guide"
            plain
            onClick={() => {
              setHidden(true)
              void setGuideHidden(true)
            }}
          >
            <X aria-hidden className="size-5" />
          </IconButton>
        )}
      </div>
      <div aria-hidden className="mt-4 h-2 rounded-full bg-blue-100 dark:bg-blue-900">
        <div
          className="h-2 rounded-full bg-blue-600 transition-[width] dark:bg-blue-400"
          style={{ width: `${(count / steps.length) * 100}%` }}
        />
      </div>
      <ol className="mt-3 grid gap-1 lg:grid-cols-2 lg:gap-x-4">
        {steps.map((step, index) => (
          <li key={step.title}>
            <Link
              to={step.to}
              state={{ add: step.add && !done[index], guide: true }}
              onClick={() => {
                if (!step.lists) void markSeen(user!, step.to)
              }}
              className={`flex min-h-15 items-center gap-3 rounded-2xl px-3 py-2 transition-colors hover:bg-blue-50 dark:hover:bg-blue-900 ${
                index === next ? 'bg-blue-50 ring-2 ring-blue-600 ring-inset dark:bg-blue-900 dark:ring-blue-400' : ''
              }`}
            >
              <span
                aria-hidden
                className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                  done[index]
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                    : index === next
                      ? 'bg-brand-600 text-white'
                      : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-100'
                }`}
              >
                {done[index] ? <Check className="size-5" strokeWidth={3} /> : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {step.title}
                  {done[index] && <span className="sr-only">, done</span>}
                </span>
                <span className="block text-sm text-muted dark:text-blue-200">{step.why}</span>
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-muted dark:text-blue-200" />
            </Link>
          </li>
        ))}
      </ol>
      {onDashboard && (
        <p className="mt-3 text-sm text-muted dark:text-blue-200">
          If you hide this, you can open it again from the menu.
        </p>
      )}
    </Card>
  )
}
