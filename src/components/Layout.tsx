import { Bell, Ellipsis, LogOut, Moon, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AlertsProvider, useAlerts } from '../lib/alerts.tsx'
import { useAuth } from '../lib/auth.tsx'
import { canOpen, homeOf, menu } from '../lib/menu.ts'
import { roleName } from '../lib/format.ts'
import { LookupsProvider } from '../lib/lookups.tsx'
import { canAdd, findTable, tables } from '../lib/tables.ts'
import { setTheme, useTheme } from '../lib/theme.ts'
import type { Profile } from '../lib/types.ts'
import AlertToast from './AlertToast.tsx'
import InstallBar from './InstallBar.tsx'
import { ErrorBox, IconButton, Notice, Switch } from './ui.tsx'

function Brand({ tagline = false }: { tagline?: boolean }) {
  return (
    <Link to="/" aria-label="Elora Media Tracker, Dashboard" className="flex min-h-11 min-w-0 items-center gap-3 rounded-full">
      <img src="/favicon.svg" alt="" width="48" height="48" className="size-11 shrink-0" />
      <span className="text-sm font-bold tracking-wide text-blue-700 dark:text-blue-400">
        ELORA <span className="text-brand-600 dark:text-brand-400">MEDIA</span>
        {tagline && (
          <span className="block text-xs font-medium tracking-normal text-muted dark:text-blue-200">Tracker</span>
        )}
      </span>
    </Link>
  )
}

const sideLook =
  'flex min-h-11.5 w-full items-center gap-3 rounded-full px-4 text-sm font-medium text-navy/85 transition-colors hover:bg-blue-100 dark:text-blue-100 dark:hover:bg-blue-900'

/** How many alerts are waiting. */
function UnreadCount({ className }: { className: string }) {
  const { unread } = useAlerts()
  if (unread === 0) return null
  return (
    <span
      aria-hidden
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums ${className}`}
    >
      {unread > 9 ? '9+' : unread}
    </span>
  )
}

function PhoneBell() {
  const { unread } = useAlerts()
  return (
    <Link
      to="/notifications"
      aria-label={unread > 0 ? `Notifications, ${unread} not read yet` : 'Notifications'}
      className="tap inline-flex size-10 items-center justify-center rounded-full ring-1 ring-blue-100 ring-inset dark:ring-blue-900"
    >
      <Bell aria-hidden className="size-5" />
      <UnreadCount className="absolute -top-1 -right-1 bg-brand-600 text-white" />
    </Link>
  )
}

function SideMenu({ profile, onLogOut }: { profile: Profile; onLogOut: () => void }) {
  const theme = useTheme()
  const name = profile.full_name?.trim() || profile.email || 'My account'
  return (
    <div className="fixed inset-y-0 left-0 hidden w-64 flex-col print:hidden! gap-6 overflow-y-auto [scrollbar-width:thin] bg-blue-50 px-4 py-6 lg:flex dark:bg-blue-950">
      <div className="px-1.5">
        <Brand tagline />
      </div>
      <nav aria-label="Main menu" className="space-y-1">
        {menu
          .filter((item) => !item.hiddenOnComputer && canOpen(item, profile))
          .map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={({ isActive }) => (isActive ? `${sideLook} bg-brand-600! font-medium! text-white!` : sideLook)}
            >
              <Icon aria-hidden className="size-5 shrink-0" />
              {label}
              {path === '/notifications' && (
                <UnreadCount className="ml-auto bg-white text-brand-700 ring-1 ring-brand-600" />
              )}
            </NavLink>
          ))}
      </nav>
      <div className="mt-auto space-y-1.5">
        <div className="flex items-center gap-3 pr-2 pl-4 text-sm font-medium text-navy/85 dark:text-blue-100">
          <Moon aria-hidden className="size-5" />
          <span className="flex-1">Dark mode</span>
          <Switch label="Dark mode" checked={theme === 'dark'} onChange={(dark) => setTheme(dark ? 'dark' : 'light')} />
        </div>
        <Link
          to="/account"
          className="flex items-center gap-3 rounded-3xl border border-blue-100 bg-white px-3 py-2.5 transition-colors hover:border-blue-300 dark:border-blue-900 dark:bg-navy-dark"
        >
          <span
            aria-hidden
            className="flex size-9.5 shrink-0 items-center justify-center rounded-full bg-blue-100 font-medium text-blue-700 dark:bg-blue-900 dark:text-blue-100"
          >
            {name[0].toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{name}</span>
            <span className="block text-xs text-muted dark:text-blue-200">{roleName(profile)}</span>
          </span>
        </Link>
        <button type="button" onClick={onLogOut} className={sideLook}>
          <LogOut aria-hidden className="size-5" />
          Log out
        </button>
      </div>
    </div>
  )
}

// The follow-up team has one page of their own, which is in More for everyone else.
const phoneItemsOf = (profile: Profile) => [
  ...menu
    .filter((item) => (item.onPhoneBar || (profile.role === 'follow_up' && item.people)) && canOpen(item, profile))
    .map(({ path, label, icon }) => ({ path, label, icon })),
  { path: '/more', label: 'More', icon: Ellipsis },
]

function PhoneBar({ profile }: { profile: Profile }) {
  const { pathname } = useLocation()
  const phoneItems = phoneItemsOf(profile)
  // The red button adds to the list on screen, or an expense from anywhere else.
  const here = findTable(pathname.match(/^\/entries\/([^/]+)/)?.[1])
  const target = [here, tables[0]].find((table) => table && canAdd(table, profile.role))
  const addPerson = profile.sees_people && (profile.role === 'follow_up' || pathname === '/people')
  // Pages that are not in the bar are reached through More, so More stays lit on them.
  const active =
    phoneItems.find(({ path }) => (path === '/' ? pathname === '/' : pathname.startsWith(path)))?.path ??
    (menu.some(({ path }) => path !== '/' && pathname.startsWith(path)) ? '/more' : null)
  return (
    <nav
      aria-label="Main menu"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-blue-100 bg-white px-2 pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden dark:border-blue-900 dark:bg-blue-950"
    >
      <div className="mx-auto flex h-14 max-w-md items-center">
        {phoneItems.map(({ path, label, icon: Icon }) => (
          <Link
            key={path}
            to={path}
            aria-current={active === path ? 'page' : undefined}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted aria-[current=page]:text-blue-700 dark:text-blue-200 dark:aria-[current=page]:text-white"
          >
            <span className="flex h-6 w-11 items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-blue-100 dark:group-aria-[current=page]:bg-blue-900">
              <Icon aria-hidden className="size-4.5" />
            </span>
            {label}
          </Link>
        ))}
        {(addPerson || target) && (
          <Link
            to={addPerson ? '/people' : `/entries/${target!.name}`}
            state={{ add: true }}
            replace={addPerson ? pathname === '/people' : target === here}
            aria-label={addPerson ? 'Add person' : `Add ${target!.one}`}
            className="tap mr-1 ml-2 flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 active:scale-[0.96]"
          >
            <Plus aria-hidden className="size-5" strokeWidth={2.5} />
          </Link>
        )}
      </div>
    </nav>
  )
}

export default function Layout({ profile }: { profile: Profile }) {
  const { logOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const { pathname } = useLocation()
  // Everything the follow-up team may open. The database refuses them the rest as well.
  const open =
    profile.role !== 'follow_up' || /^\/(people|notifications|deleted|account|install|more)(\/|$)/.test(pathname)
  const onLogOut = async () => setError(await logOut())
  return (
    <AlertsProvider>
      <div className="lg:pl-64 print:p-0!">
        <AlertToast />
        <SideMenu profile={profile} onLogOut={onLogOut} />
        <header className="print:hidden flex items-center justify-between gap-3 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] lg:hidden">
          <Brand />
          <div className="flex gap-2">
            <PhoneBell />
            <IconButton label="Log out" onClick={onLogOut}>
              <LogOut aria-hidden className="size-5" />
            </IconButton>
          </div>
        </header>
        <main className="print:max-w-none print:p-0! mx-auto max-w-7xl overflow-x-clip space-y-6 px-5 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:px-10 lg:pt-9 lg:pb-12">
          {pathname !== '/install' && <InstallBar />}
          {error && <ErrorBox>{error}</ErrorBox>}
          {profile.role === 'viewer' && (
            <div className="print:hidden">
              <Notice info>You have view-only access. Ask an admin if you need to add entries.</Notice>
            </div>
          )}
          <LookupsProvider>{open ? <Outlet /> : <Navigate to={homeOf(profile)} replace />}</LookupsProvider>
        </main>
        <PhoneBar profile={profile} />
      </div>
    </AlertsProvider>
  )
}
