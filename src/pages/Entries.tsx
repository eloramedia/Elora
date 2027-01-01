import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { IconBadge, PageHeader } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { canSee, tables } from '../lib/tables.ts'

export default function Entries() {
  const { profile } = useAuth()
  return (
    <>
      <PageHeader title="Entries" subtitle="Pick what you want to log or look up" />
      <ul className="grid divide-y divide-blue-100 sm:grid-cols-2 sm:gap-4 sm:divide-y-0 xl:grid-cols-3 dark:divide-blue-900">
        {tables
          .filter((table) => profile && canSee(table, profile.role))
          .map(({ name, title, description, icon: Icon, tint }) => (
            <li key={name}>
              <Link
                to={`/entries/${name}`}
                className="flex h-full items-center gap-3 py-4 transition-colors sm:flex-wrap sm:content-start sm:gap-y-2 sm:rounded-3xl sm:border sm:border-blue-100 sm:p-6 sm:hover:border-blue-300 sm:hover:bg-blue-50 dark:sm:border-blue-900 dark:sm:hover:border-blue-700 dark:sm:hover:bg-blue-950"
              >
                <IconBadge tint={tint} large>
                  <Icon />
                </IconBadge>
                <span aria-hidden className="hidden basis-full sm:block" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold sm:text-lg sm:font-extrabold">{title}</span>
                  <span className="mt-0.5 block text-sm text-muted dark:text-blue-200">{description}</span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted dark:text-blue-200" />
              </Link>
            </li>
          ))}
      </ul>
    </>
  )
}
