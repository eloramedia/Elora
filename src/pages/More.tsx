import { ChevronRight, LogOut, Moon, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ErrorBox, PageHeader, Switch } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { canOpen, menu } from '../lib/menu.ts'
import { setTheme, useTheme } from '../lib/theme.ts'

const tints = {
  blue: 'bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-200',
  red: 'bg-brand-100 text-brand-600 dark:bg-brand-950 dark:text-brand-300',
  grey: 'bg-slate-100 text-muted dark:bg-slate-800 dark:text-slate-200',
}

interface RowProps {
  icon: LucideIcon
  tint: keyof typeof tints
  label: string
  description?: string
  end: ReactNode
}

function RowContent({ icon: Icon, tint, label, description, end }: RowProps) {
  return (
    <>
      <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center rounded-full ${tints[tint]}`}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        {description && <span className="block text-sm text-muted dark:text-blue-200">{description}</span>}
      </span>
      {end}
    </>
  )
}

const rowLook = 'flex min-h-18 w-full items-center gap-3 py-3 text-left'
const arrow = <ChevronRight aria-hidden className="size-5 shrink-0 text-muted dark:text-blue-200" />

export default function More() {
  const { profile, logOut } = useAuth()
  const theme = useTheme()
  const [error, setError] = useState<string | null>(null)
  const items = menu.filter((item) => !item.onPhoneBar && profile && canOpen(item, profile.role))

  return (
    <div className="space-y-6">
      <PageHeader title="More" />
      {error && <ErrorBox>{error}</ErrorBox>}
      <ul className="divide-y divide-blue-100 dark:divide-blue-900">
        {items.map((item) => (
          <li key={item.path}>
            <Link to={item.path} className={rowLook}>
              <RowContent
                icon={item.icon}
                tint={item.path === '/admin' ? 'red' : 'blue'}
                label={item.label}
                description={item.description}
                end={arrow}
              />
            </Link>
          </li>
        ))}
        <li className={rowLook}>
          <RowContent
            icon={Moon}
            tint="grey"
            label="Dark mode"
            end={
              <Switch
                label="Dark mode"
                checked={theme === 'dark'}
                onChange={(dark) => setTheme(dark ? 'dark' : 'light')}
              />
            }
          />
        </li>
        <li>
          <button type="button" className={rowLook} onClick={async () => setError(await logOut())}>
            <RowContent icon={LogOut} tint="red" label="Log out" end={arrow} />
          </button>
        </li>
      </ul>
    </div>
  )
}
