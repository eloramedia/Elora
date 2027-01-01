import { format, parseISO } from 'date-fns'
import { ALL_DATES, monthPeriod, type Period } from '../lib/calc.ts'
import { Field, Input, Select } from './ui.tsx'

/** True when the first date is after the last one. */
export const isBackwards = ({ from, to }: Period) => Boolean(from && to && from > to)
export const BACKWARDS = 'The From date is after the To date.'

interface Props {
  period: Period
  onChange: (period: Period) => void
}

/** From and To, side by side. */
export default function PeriodFields({ period, onChange }: Props) {
  return (
    <>
      <Field label="From">
        <Input
          type="date"
          value={period.from}
          onChange={(event) => onChange({ ...period, from: event.target.value })}
        />
      </Field>
      <Field label="To" error={isBackwards(period) ? BACKWARDS : undefined}>
        <Input type="date" value={period.to} onChange={(event) => onChange({ ...period, to: event.target.value })} />
      </Field>
    </>
  )
}

/** The month that a period covers exactly, as YYYY-MM, or empty. */
export function monthOf(period: Period): string {
  const month = period.from.slice(0, 7)
  return month && monthPeriod(month).from === period.from && monthPeriod(month).to === period.to ? month : ''
}

/** Fills in From and To with one pick. It empties when they no longer match a whole month. */
export function MonthField({ label, period, months, onChange }: Props & { label: string; months: string[] }) {
  const month = monthOf(period)
  const list = month && !months.includes(month) ? [month, ...months] : months
  const everything = !period.from && !period.to
  return (
    <Field label={label}>
      <Select
        value={everything ? 'all' : month}
        placeholder="Own dates"
        onChange={(next) => onChange(next === 'all' ? ALL_DATES : monthPeriod(next))}
        options={[
          { value: 'all', label: 'All months' },
          ...list.map((value) => ({ value, label: format(parseISO(`${value}-01`), 'MMMM yyyy') })),
        ]}
      />
    </Field>
  )
}
