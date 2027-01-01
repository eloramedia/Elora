import type { LucideIcon } from 'lucide-react'

/** One short message in the middle of a page. */
export default function Message({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex min-h-[60dvh] animate-rise flex-col items-center justify-center gap-5 text-center">
      <span
        aria-hidden
        className="flex size-22 items-center justify-center rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-200"
      >
        <Icon className="size-10" />
      </span>
      <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
      <p className="text-muted dark:text-blue-200">{text}</p>
    </div>
  )
}
