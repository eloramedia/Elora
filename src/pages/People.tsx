import { CalendarClock, ChevronRight, KeyRound, Plus, Search, Table2, Upload } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import PersonForm from '../components/PersonForm.tsx'
import { Button, Card, Empty, Field, IconBadge, Input, Notice, PageHeader, Select } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { showChoice, showCount, showDate, today } from '../lib/format.ts'
import { booksOf, feelings, loadPeople, type ContactPerson, type PeopleEvent } from '../lib/people.ts'
import { countryName, showPhone } from '../lib/phone.ts'
import { friendlyError } from '../lib/supabase.ts'

const STEP = 50
const noFilters = { country: '', event: '', book: '', feeling: '', followUp: '' }
const linkLook =
  'pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300'

/** Finds "0803 123" in a saved +234803123… as well, by leaving out spaces and the first 0. */
function matches(person: ContactPerson, search: string): boolean {
  const words = search.trim().toLowerCase()
  if (!words) return true
  const digits = words.replace(/\D/g, '').replace(/^0+/, '')
  return (
    [person.full_name, person.email, person.city].some((text) => text?.toLowerCase().includes(words)) ||
    (digits.length >= 3 &&
      !/[a-z]/.test(words) &&
      [person.phone, person.whatsapp].some((number) => number?.includes(digits)))
  )
}

/** Their day to be contacted again has come. */
const isDue = (person: ContactPerson) => Boolean(person.follow_up_on && person.follow_up_on <= today())

/** What shows under a name: where, how to reach them, and how it is going. */
const linesOf = (person: ContactPerson) =>
  [
    [person.city, countryName(person.country)].filter(Boolean).join(', '),
    person.phone ? showPhone(person.phone) : (person.email ?? 'No phone or email yet'),
    [
      person.feelings.map(showChoice).join(', '),
      person.last_contacted_at ? `Contacted ${showDate(person.last_contacted_at)}` : 'Not contacted yet',
    ]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean)

export default function People() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation() as { state: { add?: boolean; notice?: string } | null }
  // The daily alert opens the list this way.
  const [params] = useSearchParams()
  const [data, setData] = useState<{ people: ContactPerson[]; events: PeopleEvent[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(() => ({
    ...noFilters,
    followUp: params.get('follow-up') === 'due' ? 'due' : '',
  }))
  const [limit, setLimit] = useState(STEP)

  const load = useCallback(async () => {
    setError(null)
    try {
      setData(await loadPeople())
    } catch (problem) {
      setError(friendlyError(problem))
    }
  }, [])
  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  const add = () => navigate('/people', { replace: true, state: { add: true } })
  const header = (
    <PageHeader
      title="People"
      subtitle="Everyone you follow up, and how to reach them"
      actions={
        <div className="flex flex-wrap gap-2.5">
          <Button icon={<Plus aria-hidden className="size-5" />} onClick={add}>
            Add person
          </Button>
          <Link to="/people/import" className={linkLook}>
            <Upload aria-hidden className="size-5" />
            Import
          </Link>
          {profile?.role === 'admin' && (
            <>
              <Link to="/people/access" className={linkLook}>
                <KeyRound aria-hidden className="size-5" />
                Access
              </Link>
              <Link to="/people/google-sheet" className={linkLook}>
                <Table2 aria-hidden className="size-5" />
                Google Sheet
              </Link>
            </>
          )}
        </div>
      }
    />
  )
  if (!data) {
    return (
      <>
        {header}
        <Waiting error={error} retry={() => void load()} />
      </>
    )
  }

  const { people, events } = data
  const found = people.filter(
    (person) =>
      matches(person, search) &&
      (!filters.country || person.country === filters.country) &&
      (!filters.event || person.event_ids.includes(filters.event)) &&
      (!filters.book || person.books.includes(filters.book)) &&
      (!filters.feeling || person.feelings.includes(filters.feeling)) &&
      (!filters.followUp || isDue(person)),
  )
  const set = (change: Partial<typeof noFilters>) => {
    setFilters((current) => ({ ...current, ...change }))
    setLimit(STEP)
  }
  const dueCount = people.filter(isDue).length
  const used = search.trim() !== '' || Object.values(filters).some(Boolean)
  const usedCountries = [...new Set(people.map((person) => person.country))].filter((code): code is string =>
    Boolean(code),
  )
  const pick = (
    label: string,
    key: keyof typeof noFilters,
    all: string,
    options: { value: string; label: string }[],
  ) => (
    <Field label={label}>
      <Select
        value={filters[key]}
        onChange={(value) => set({ [key]: value })}
        options={[{ value: '', label: all }, ...options]}
      />
    </Field>
  )

  return (
    <>
      {header}
      {state?.notice && <Notice>{state.notice}</Notice>}
      {people.length === 0 ? (
        <Empty>
          No people yet. Press Add person for the first one, or Import to bring in a spreadsheet or phone contacts.
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4">
            <div className="col-span-2 lg:col-span-4">
              <Field label="Search" hideLabel>
                <Input
                  type="search"
                  lead={<Search aria-hidden className="size-5" />}
                  placeholder="Name, phone, email or city"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value)
                    setLimit(STEP)
                  }}
                />
              </Field>
            </div>
            {pick(
              'Country',
              'country',
              'All countries',
              usedCountries
                .map((value) => ({ value, label: countryName(value) }))
                .sort((a, b) => a.label.localeCompare(b.label)),
            )}
            {pick(
              'Event',
              'event',
              'All events',
              events.map((event) => ({ value: event.id, label: event.name })),
            )}
            {pick(
              'Book',
              'book',
              'All books',
              booksOf(people).map((value) => ({ value, label: value })),
            )}
            {pick(
              'How they feel',
              'feeling',
              'All',
              feelings.map((value) => ({ value, label: showChoice(value) })),
            )}
          </div>
          {(dueCount > 0 || filters.followUp) && (
            <button
              type="button"
              aria-pressed={filters.followUp !== ''}
              onClick={() => set({ followUp: filters.followUp ? '' : 'due' })}
              className="pill bg-brand-100 text-brand-800 aria-pressed:bg-brand-600 aria-pressed:text-white dark:bg-brand-950 dark:text-brand-200"
            >
              <CalendarClock aria-hidden className="size-4.5" />
              To contact now ({showCount(dueCount)})
            </button>
          )}
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p role="status" className="font-medium">
              {showCount(found.length)} {found.length === 1 ? 'person' : 'people'}
            </p>
            {used && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  set(noFilters)
                }}
                className="min-h-11 font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300"
              >
                Clear filters
              </button>
            )}
          </div>
          {found.length === 0 ? (
            <Empty>
              {filters.followUp && dueCount === 0
                ? 'Nobody is waiting for a follow-up now.'
                : 'Nobody matches. Try fewer filters.'}
            </Empty>
          ) : (
            <Card>
              <ul className="divide-y divide-blue-100 dark:divide-blue-900">
                {found.slice(0, limit).map((person) => (
                  <li key={person.id}>
                    <Link
                      to={`/people/${person.id}`}
                      className="-mx-2 flex items-center gap-2 rounded-2xl px-2 py-3.5 transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                    >
                      <IconBadge tint="blue" large>
                        {person.full_name.trim()[0].toUpperCase()}
                      </IconBadge>
                      <span className="ml-1 min-w-0 flex-1 text-sm text-muted dark:text-blue-200">
                        <span className="block text-base font-medium break-words text-navy dark:text-blue-50">
                          {person.full_name}
                        </span>
                        {linesOf(person).map((line) => (
                          <span key={line} className="block truncate">
                            {line}
                          </span>
                        ))}
                        {person.follow_up_on && (
                          <span className={isDue(person) ? 'block text-brand-700 dark:text-brand-300' : 'block'}>
                            {isDue(person) ? 'Contact now, due' : 'Contact again'} {showDate(person.follow_up_on)}
                          </span>
                        )}
                      </span>
                      <ChevronRight aria-hidden className="size-4.5 shrink-0 text-muted dark:text-blue-200" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {found.length > limit && (
            <Button variant="secondary" onClick={() => setLimit(limit + STEP)}>
              Show more
            </Button>
          )}
        </>
      )}
      {state?.add && (
        <PersonForm
          people={people}
          events={events}
          onClose={() => navigate('/people', { replace: true })}
          onSaved={(id, name) =>
            navigate(`/people/${id}`, { replace: true, state: { notice: `${name} is saved.`, next: true } })
          }
        />
      )}
    </>
  )
}
