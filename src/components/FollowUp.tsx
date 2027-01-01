import { addDays, addMonths, format } from 'date-fns'
import { CalendarClock } from 'lucide-react'
import { useState } from 'react'
import { showDate, today } from '../lib/format.ts'
import type { ContactPerson } from '../lib/people.ts'
import { friendlyError, NO_PERMISSION, supabase } from '../lib/supabase.ts'
import Section from './Section.tsx'
import { Button, ErrorBox, Field, Input, Modal } from './ui.tsx'

const day = (date: Date) => format(date, 'yyyy-MM-dd')

/** A date to contact someone again, with the usual choices one tap away. */
export function FollowUpField({
  value,
  onChange,
  optional,
}: {
  value: string
  onChange: (date: string) => void
  optional?: boolean
}) {
  const now = new Date()
  const quick = [
    { label: 'Tomorrow', date: day(addDays(now, 1)) },
    { label: 'In 1 week', date: day(addDays(now, 7)) },
    { label: 'In 1 month', date: day(addMonths(now, 1)) },
  ]
  return (
    <div>
      <Field
        label="Contact again on"
        optional={optional}
        hint="Everyone who can open People gets an alert at 8 AM that day."
      >
        <Input
          type="date"
          min={day(addDays(now, 1))}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        {quick.map(({ label, date }) => (
          <button
            key={label}
            type="button"
            aria-pressed={value === date}
            onClick={() => onChange(value === date ? '' : date)}
            className="pill ring-1 ring-blue-200 ring-inset aria-pressed:bg-blue-600 aria-pressed:text-white dark:ring-blue-800"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Null when it is saved, or what went wrong. */
export async function saveFollowUp(personId: string, date: string | null): Promise<string | null> {
  const { data, error } = await supabase().from('people').update({ follow_up_on: date }).eq('id', personId).select('id')
  if (error) return friendlyError(error)
  return data.length === 0 ? NO_PERMISSION : null
}

function FollowUpDialog({
  person,
  onClose,
  onSaved,
}: {
  person: ContactPerson
  onClose: () => void
  onSaved: () => void
}) {
  const [date, setDate] = useState(person.follow_up_on && person.follow_up_on > today() ? person.follow_up_on : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!date) return setError('Choose a date first.')
    if (date <= today()) return setError('Choose tomorrow or a later day.')
    setBusy(true)
    const problem = await saveFollowUp(person.id, date)
    setBusy(false)
    if (problem) setError(problem)
    else onSaved()
  }

  return (
    <Modal
      title="Follow-up reminder"
      onClose={onClose}
      locked={busy}
      onSubmit={() => void save()}
      footer={(close) => (
        <>
          <Button variant="secondary" disabled={busy} onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" busy={busy} className="flex-2">
            Save reminder
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <FollowUpField value={date} onChange={setDate} />
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
    </Modal>
  )
}

/** The card on a person's page. */
export default function FollowUp({ person, onChanged }: { person: ContactPerson; onChanged: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const date = person.follow_up_on
  const due = date ? date <= today() : false

  async function remove() {
    setBusy(true)
    const problem = await saveFollowUp(person.id, null)
    setBusy(false)
    setError(problem)
    if (!problem) onChanged('Reminder removed.')
  }

  return (
    <Section title="Follow-up reminder">
      {date ? (
        <p className={due ? 'font-medium text-brand-700 dark:text-brand-300' : ''}>
          {due
            ? date === today()
              ? 'Contact them today.'
              : `Was due on ${showDate(date)}.`
            : `Contact again on ${showDate(date)}.`}
          {due && (
            <span className="mt-1 block text-sm font-normal text-muted dark:text-blue-200">
              Contact them above, or press Note a contact. Then this reminder is done.
            </span>
          )}
        </p>
      ) : (
        <p className="text-muted dark:text-blue-200">No reminder set. Pick a day to contact them again.</p>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Button
          variant="soft"
          disabled={busy}
          icon={<CalendarClock aria-hidden className="size-4.5" />}
          onClick={() => setOpen(true)}
        >
          {date ? 'Change date' : 'Set a date'}
        </Button>
        {date && (
          <Button variant="secondary" busy={busy} onClick={() => void remove()}>
            Remove
          </Button>
        )}
      </div>
      {open && (
        <FollowUpDialog
          person={person}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false)
            setError(null)
            onChanged('Reminder saved.')
          }}
        />
      )}
    </Section>
  )
}
