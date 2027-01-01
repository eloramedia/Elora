import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { showChoice, showDate } from '../lib/format.ts'
import {
  booksOf,
  feelings,
  findSaved,
  foundThrough,
  type ContactPerson,
  type PeopleEvent,
  type PersonDetails,
} from '../lib/people.ts'
import { countryOptions, HOME_COUNTRY, readPhone, showPhone } from '../lib/phone.ts'
import { friendlyError, NO_PERMISSION, supabase } from '../lib/supabase.ts'
import { Button, ErrorBox, Field, Input, Modal, Select, Switch, TextArea } from './ui.tsx'

/** What has been picked so far, each with a way to take it off again. */
function Picked({ items, onRemove }: { items: { value: string; label: string }[]; onRemove: (value: string) => void }) {
  if (items.length === 0) return null
  return (
    <ul className="mb-2 flex flex-wrap gap-2">
      {items.map(({ value, label }) => (
        <li key={value} className="max-w-full">
          <button
            type="button"
            aria-label={`Remove ${label}`}
            onClick={() => onRemove(value)}
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-blue-100 px-4 text-sm font-bold text-blue-700 transition-colors hover:bg-blue-200 dark:bg-blue-900 dark:text-blue-100"
          >
            <span className="truncate">{label}</span>
            <X aria-hidden className="size-4 shrink-0" />
          </button>
        </li>
      ))}
    </ul>
  )
}

interface Props {
  /** Left out for someone new. */
  person?: ContactPerson
  people: ContactPerson[]
  events: PeopleEvent[]
  onClose: () => void
  onSaved: (id: string, name: string) => void
}

export default function PersonForm({ person, people, events, onClose, onSaved }: Props) {
  const [name, setName] = useState(person?.full_name ?? '')
  const [country, setCountry] = useState(person ? (person.country ?? '') : HOME_COUNTRY)
  const [phone, setPhone] = useState(person?.phone ? showPhone(person.phone) : '')
  const [same, setSame] = useState(person ? person.whatsapp === person.phone : true)
  const [whatsapp, setWhatsapp] = useState(person?.whatsapp ? showPhone(person.whatsapp) : '')
  const [email, setEmail] = useState(person?.email ?? '')
  const [city, setCity] = useState(person?.city ?? '')
  const [found, setFound] = useState(person?.found_through ?? '')
  const [eventIds, setEventIds] = useState(person?.event_ids ?? [])
  const [books, setBooks] = useState(person?.books ?? [])
  const [book, setBook] = useState('')
  const [feels, setFeels] = useState(person?.feelings ?? [])
  const [notes, setNotes] = useState(person?.notes ?? '')
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone' | 'whatsapp' | 'email', string>>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [touched, setTouched] = useState(false)

  const readNumber = (text: string) => (text.trim() ? readPhone(text, country || HOME_COUNTRY) : null)
  const phoneNumber = readNumber(phone)
  const whatsappNumber = same ? phoneNumber : readNumber(whatsapp)
  const twin = findSaved(
    people,
    person?.id,
  )({
    phone: phoneNumber?.number ?? null,
    whatsapp: whatsappNumber?.number ?? null,
    email: email.trim() || null,
  })

  const numberHint = (text: string, number: ReturnType<typeof readPhone>, example: string) =>
    !text.trim() || !number
      ? example
      : number.sure
        ? `Saved as ${showPhone(number.number)}`
        : `Saved as ${showPhone(number.number)}. This looks too short or too long, so check it.`

  function addBook() {
    const title = book.trim()
    setBook('')
    if (title && !books.some((each) => each.toLowerCase() === title.toLowerCase())) setBooks([...books, title])
  }

  async function save() {
    const address = email.trim()
    const wrong = {
      ...(name.trim() ? {} : { name: 'Enter their name.' }),
      ...(phone.trim() && !phoneNumber
        ? { phone: 'This is not a phone number. Check it, or choose another country.' }
        : {}),
      ...(!same && whatsapp.trim() && !whatsappNumber
        ? { whatsapp: 'This is not a phone number. Check it, or choose another country.' }
        : {}),
      ...(address && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address) ? { email: 'Check this email address.' } : {}),
    }
    setErrors(wrong)
    setFailure(null)
    if (Object.keys(wrong).length > 0) return setFailure('Please fix the fields marked in red.')
    // A title still in the box counts, even if Add was not pressed.
    const lastBook = book.trim()
    const values: PersonDetails = {
      full_name: name.trim(),
      phone: phoneNumber?.number ?? null,
      whatsapp: whatsappNumber?.number ?? null,
      email: address || null,
      country: country || null,
      city: city.trim() || null,
      found_through: found || null,
      event_ids: eventIds,
      books: lastBook && !books.includes(lastBook) ? [...books, lastBook] : books,
      feelings: feels,
      notes: notes.trim() || null,
    }
    setBusy(true)
    const table = supabase().from('people')
    const { data, error } = await (person
      ? table.update(values).eq('id', person.id).select('id')
      : table.insert(values).select('id'))
    if (error || data.length === 0) {
      setBusy(false)
      return setFailure(error ? friendlyError(error) : NO_PERMISSION)
    }
    onSaved(String(data[0].id), values.full_name)
  }

  const eventLabel = (event: PeopleEvent) => `${event.name}, ${showDate(event.event_date)}`
  return (
    <Modal
      title={person ? 'Edit person' : 'Add person'}
      onClose={onClose}
      dirty={touched}
      locked={busy}
      onSubmit={() => void save()}
      footer={(close) => (
        <>
          <Button variant="secondary" disabled={busy} onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" busy={busy} className="flex-2">
            {person ? 'Save changes' : 'Save person'}
          </Button>
        </>
      )}
    >
      <div
        className="space-y-5"
        onChange={() => setTouched(true)}
        onClick={(event) => (event.target as Element).closest('li, [role=switch]') && setTouched(true)}
      >
        <Field label="Full name" required error={errors.name}>
          <Input
            autoComplete="off"
            maxLength={120}
            placeholder="Example: Grace Bello"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field label="Country" optional hint="Choose this first, so the phone number gets the right country code.">
          <Select
            value={country}
            onChange={setCountry}
            options={[{ value: '', label: 'Not known' }, ...countryOptions]}
          />
        </Field>
        <Field
          label="Phone"
          optional
          error={errors.phone}
          hint={numberHint(phone, phoneNumber, 'Type it the way it is written, with or without the country code.')}
        >
          <Input
            type="tel"
            autoComplete="off"
            placeholder="Example: 0803 123 4567"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
        </Field>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-bold">WhatsApp is the same number</p>
          <Switch label="WhatsApp is the same number" checked={same} onChange={setSame} />
        </div>
        {!same && (
          <Field
            label="WhatsApp"
            optional
            error={errors.whatsapp}
            hint={numberHint(whatsapp, whatsappNumber, 'Leave it empty if they are not on WhatsApp.')}
          >
            <Input
              type="tel"
              autoComplete="off"
              value={whatsapp}
              onChange={(event) => setWhatsapp(event.target.value)}
            />
          </Field>
        )}
        <Field label="Email" optional error={errors.email}>
          <Input
            type="email"
            autoComplete="off"
            placeholder="Example: grace@gmail.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        {twin && (
          <div role="status" className="rounded-2xl bg-amber-100 p-4 text-sm font-semibold text-amber-950">
            {twin.full_name} is already saved with this number or email.{' '}
            <Link to={`/people/${twin.id}`} className="inline-flex min-h-11 items-center font-bold underline">
              Open {twin.full_name}
            </Link>
            <p>You can still save this person, for example when a family shares a phone.</p>
          </div>
        )}
        <Field label="City" optional>
          <Input
            autoComplete="off"
            maxLength={120}
            placeholder="Example: Ibadan"
            value={city}
            onChange={(event) => setCity(event.target.value)}
          />
        </Field>
        <Field label="How they found you" optional>
          <Select
            value={found}
            onChange={setFound}
            options={[
              { value: '', label: 'Not known' },
              ...foundThrough.map((value) => ({ value, label: showChoice(value) })),
            ]}
          />
        </Field>
        <div>
          <Field
            label="Events they came to"
            optional
            hint={events.length === 0 ? 'No events in the app yet.' : undefined}
          >
            <Picked
              items={events
                .filter((event) => eventIds.includes(event.id))
                .map((event) => ({ value: event.id, label: eventLabel(event) }))}
              onRemove={(id) => setEventIds(eventIds.filter((each) => each !== id))}
            />
            <Select
              value=""
              placeholder="Choose an event"
              disabled={events.length === 0}
              onChange={(id) => setEventIds([...eventIds, id])}
              options={events
                .filter((event) => !eventIds.includes(event.id))
                .map((event) => ({ value: event.id, label: eventLabel(event) }))}
            />
          </Field>
        </div>
        <Field
          label="Books they have"
          optional
          hint="Type a title and press Add. Titles used before appear as you type."
        >
          <Picked
            items={books.map((title) => ({ value: title, label: title }))}
            onRemove={(title) => setBooks(books.filter((each) => each !== title))}
          />
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Input
                autoComplete="off"
                maxLength={120}
                list="book-titles"
                placeholder="Book title"
                value={book}
                onChange={(event) => setBook(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || !book.trim()) return
                  event.preventDefault()
                  addBook()
                }}
              />
            </div>
            <Button
              variant="soft"
              disabled={!book.trim()}
              icon={<Plus aria-hidden className="size-5" />}
              onClick={addBook}
            >
              Add
            </Button>
          </div>
          <datalist id="book-titles">
            {booksOf(people).map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-bold">
            How they feel <span className="font-medium text-muted dark:text-blue-200">(optional, choose any)</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {feelings.map((feeling) => (
              <label
                key={feeling}
                className="relative inline-flex min-h-11 cursor-pointer items-center rounded-full px-5 text-sm font-bold ring-1 ring-blue-200 ring-inset transition-colors has-checked:bg-blue-600 has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:ring-blue-800"
              >
                <input
                  type="checkbox"
                  checked={feels.includes(feeling)}
                  onChange={(event) =>
                    setFeels(event.target.checked ? [...feels, feeling] : feels.filter((each) => each !== feeling))
                  }
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                {showChoice(feeling)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Notes" optional hint="Only admins and the people they let in can read this.">
          <TextArea
            rows={4}
            maxLength={5000}
            placeholder="Example: Wants prayer for a new job. Asked about the next meeting."
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </Field>
        {failure && <ErrorBox>{failure}</ErrorBox>}
      </div>
    </Modal>
  )
}
