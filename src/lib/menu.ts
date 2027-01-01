import {
  Bell,
  Building2,
  ChartPie,
  FileText,
  LayoutDashboard,
  ListChecks,
  ReceiptText,
  Shield,
  Smartphone,
  TrendingUp,
  Upload,
  User,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { Role } from './types.ts'

export interface MenuItem {
  path: string
  label: string
  description: string
  icon: LucideIcon
  /** Who can open it. Everyone with access when left out. */
  roles?: Role[]
  /** In the bar at the bottom of phones. The others are on the More page. */
  onPhoneBar?: boolean
  /** Reached from the person's name on computers, so it is not in the side menu. */
  hiddenOnComputer?: boolean
}

export const menu: MenuItem[] = [
  { path: '/', label: 'Dashboard', description: 'This month at a glance', icon: LayoutDashboard, onPhoneBar: true },
  { path: '/notifications', label: 'Notifications', description: 'Your alerts and their settings', icon: Bell },
  { path: '/entries', label: 'Entries', description: 'Log or look up anything', icon: ReceiptText, onPhoneBar: true },
  { path: '/reports', label: 'Reports', description: 'Filters, charts and PDF', icon: ChartPie, onPhoneBar: true },
  {
    path: '/create-report',
    label: 'Create report',
    description: 'Ready-made PDF reports',
    icon: FileText,
    roles: ['admin', 'finance', 'viewer'],
  },
  { path: '/team', label: 'Team pay', description: 'Jobs, paid and owed', icon: Wallet, onPhoneBar: true },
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
    path: '/import',
    label: 'Import CSV',
    description: 'Add many rows at once',
    icon: Upload,
    roles: ['admin', 'finance', 'member'],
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
  { path: '/get-started', label: 'Get started', description: 'The first steps, in order', icon: ListChecks },
  { path: '/install', label: 'Install app', description: 'Put it on your phone or computer', icon: Smartphone },
]

export function canOpen(item: Pick<MenuItem, 'roles'>, role: Role) {
  return !item.roles || item.roles.includes(role)
}
