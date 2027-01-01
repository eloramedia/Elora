import { Bell, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAlerts } from '../lib/alerts.tsx'
import { IconBadge } from './ui.tsx'

/** A new alert on top of the page. It leaves by itself after a few seconds. */
export default function AlertToast() {
  const { arrived, dismiss, markRead } = useAlerts()
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto max-w-md lg:right-6 lg:left-auto lg:mx-0 lg:w-96 print:hidden"
    >
      {arrived && (
        <div className="pointer-events-auto flex animate-rise items-center gap-1 rounded-3xl border border-blue-200 bg-white p-2 shadow-soft dark:border-blue-800 dark:bg-blue-950">
          <Link
            to={arrived.link ?? '/notifications'}
            onClick={() => {
              void markRead([arrived.id])
              dismiss()
            }}
            className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2"
          >
            <IconBadge tint="red" large>
              <Bell />
            </IconBadge>
            <span className="min-w-0">
              <span className="block font-extrabold break-words">{arrived.title}</span>
              <span className="line-clamp-2 text-sm break-words text-muted dark:text-blue-200">{arrived.body}</span>
            </span>
          </Link>
          <button
            type="button"
            aria-label="Close alert"
            onClick={dismiss}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>
      )}
    </div>
  )
}
