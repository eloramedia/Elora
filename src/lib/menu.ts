import {
  Bell,
  BookUser,
  Building2,
  ChartPie,
  FileText,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  Shield,
  Smartphone,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { Profile, Role } from './types.ts'

export interface MenuItem {
  path: string
  label: string
  description: string
  icon: LucideIcon
  /** Who can open it. Everyone with access when left out. */
  roles?: Role[]
  /** Only for people an admin lets into People. */
  people?: boolean
  /** In the bar at the bottom of phones. The others are on the More page. */
  onPhoneBar?: boolean
  /** Reached from the person's name on computers, so it is not in the side menu. */
  hiddenOnComputer?: boolean
}

// Everyone but the follow-up team, who only has People.
const team: Role[] = ['admin', 'finance', 'member', 'viewer']

export const menu: MenuItem[] = [
  {
    path: '/',
    label: 'Dashboard',
    description: 'This month at a glance',
    icon: LayoutDashboard,
    roles: team,
    onPhoneBar: true,
  },
  {
    path: '/notifications',
    label: 'Notifications',
    description: 'Your alerts and their settings',
    icon: Bell,
  },
  {
    path: '/entries',
    label: 'Entries',
    description: 'Log or look up anything',
    icon: ReceiptText,
    roles: team,
    onPhoneBar: true,
  },
  {
    path: '/reports',
    label: 'Reports',
    description: 'Filters, charts and PDF',
    icon: ChartPie,
    roles: team,
    onPhoneBar: true,
  },
  {
    path: '/create-report',
    label: 'Create report',
    description: 'Ready-made PDF reports',
    icon: FileText,
    roles: ['admin', 'finance', 'viewer'],
  },
  { path: '/team', label: 'Team pay', description: 'Jobs, paid and owed', icon: Wallet, roles: team, onPhoneBar: true },
  {
    path: '/profit',
    label: 'Profit per event',
    description: 'Fee minus every cost',
    icon: TrendingUp,
    roles: ['admin', 'finance', 'viewer'],
  },
  {
    path: '/clients',
    label: 'Clients',
    description: 'Your top clients, and a page for each',
    icon: Building2,
    roles: ['admin', 'finance', 'viewer'],
  },
  {
    path: '/people',
    label: 'People',
    description: 'Everyone you follow up, and how to reach them',
    icon: BookUser,
    people: true,
  },
  {
    path: '/import',
    label: 'Import CSV',
    description: 'Add many rows at once',
    icon: Upload,
    roles: ['admin', 'finance', 'member'],
  },
  {
    path: '/deleted',
    label: 'Recently deleted',
    description: 'Bring back what was deleted by mistake',
    icon: Trash2,
    roles: ['admin', 'finance', 'member', 'follow_up'],
  },
  {
    path: '/admin',
    label: 'Admin',
    description: 'Invites, roles, weekly report and charts link',
    icon: Shield,
    roles: ['admin'],
  },
  {
    path: '/account',
    label: 'My account',
    description: 'Your name and password',
    icon: User,
    hiddenOnComputer: true,
  },
  {
    path: '/get-started',
    label: 'Get started',
    description: 'The first steps, in order',
    icon: ListChecks,
    roles: team,
  },
  { path: '/install', label: 'Install app', description: 'Put it on your phone or computer', icon: Smartphone },
]

export function canOpen(item: Pick<MenuItem, 'roles' | 'people'>, profile: Profile) {
  return (!item.roles || item.roles.includes(profile.role)) && (!item.people || profile.sees_people === true)
}

/** The follow-up team's first page is People, because the dashboard is about money. */
export const homeOf = (profile: Profile) =>
  profile.role !== 'follow_up' ? '/' : profile.sees_people ? '/people' : '/account'
