import { format, parseISO } from 'date-fns'
import type { Settings } from './types.ts'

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
export function showChoice(value: string): string {
  const text = value.replaceAll('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
