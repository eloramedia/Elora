import { format, parseISO } from 'date-fns'
import type { Settings, Profile } from './types.ts'

export const MISSING = '—'

/** The person's own current month, such as "January 2027". */
export function thisMonth(): string {
  return format(new Date(), 'MMMM yyyy')
}

/** The person's own day, the way the database stores dates. */
export function today(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

/** "2027-01-05" becomes "5 Jan 2027". */
export function showDate(date: string): string {
  return format(parseISO(date), 'd MMM yyyy')
}

/** "2027-01-05" becomes "5 Jan", for places where the year is already clear. */
export function showDay(date: string): string {
  return format(parseISO(date), 'd MMM')
}

/** "2027-01-05" becomes "Tue 5 Jan". */
export function showWeekday(date: string): string {
  return format(parseISO(date), 'EEE d MMM')
}

/** One day, or "5 to 7 Mar 2027" for something that runs over several days. */
export function showDates(from: string, to?: unknown): string {
  if (!to || to === from) return showDate(from)
  const last = String(to)
  const start =
    from.slice(0, 7) === last.slice(0, 7) ? 'd' : from.slice(0, 4) === last.slice(0, 4) ? 'd MMM' : 'd MMM yyyy'
  return `${format(parseISO(from), start)} to ${showDate(last)}`
}

/** "Grace Church, Youth Conference". The client is left out when the title already names them. */
export function eventName(title: string, client: string | null | undefined): string {
  return client && !title.toLowerCase().includes(client.toLowerCase()) ? `${client}, ${title}` : title
}

/** ₦1,250,000.00 or -₦5,000.00 */
export function showMoney(amount: number, settings: Settings | null): string {
  const digits = Math.abs(amount).toLocaleString(settings?.locale ?? 'en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `${amount < 0 ? '-' : ''}${settings?.currency_symbol ?? '₦'}${digits}`
}

export function showCount(count: number): string {
  return count.toLocaleString('en-NG')
}

/** "video_metrics" becomes "Video metrics". */
export const roleName = ({ role, super_admin }: Pick<Profile, 'role' | 'super_admin'>) =>
  super_admin ? 'Super admin' : showChoice(role)

export function showChoice(value: string): string {
  if (value === 'follow_up') return 'Follow-up team'
  const text = value.replaceAll('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
