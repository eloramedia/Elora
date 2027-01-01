import { format } from 'date-fns'

/** The person's own current month, such as "January 2027". */
export function thisMonth(): string {
  return format(new Date(), 'MMMM yyyy')
}
