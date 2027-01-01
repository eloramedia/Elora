import { Download, FileUp, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import Section from '../components/Section.tsx'
import { Button, Empty, ErrorBox, Field, Input, Loading, PageHeader, Select } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { showCount } from '../lib/format.ts'
import { loadPeople, type ContactPerson, type PeopleEvent } from '../lib/people.ts'
import {
  checkPeople,
  columns,
  guessColumns,
  readPeopleFile,
  type Checked,
  type Mapping,
  type PeopleFile,
} from '../lib/peopleImport.ts'
import { countryOptions, HOME_COUNTRY, showPhone } from '../lib/phone.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'

// Phones go by the kind of file rather than its name, and some do not know the kind at all.
const ACCEPTED = [
  '.xlsx,.csv,.vcf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv,text/comma-separated-values,text/vcard,text/x-vcard,application/octet-stream',
].join(',')
const SHOWN = 100
const BATCH = 200

const count = (number: number) => `${showCount(number)} ${number === 1 ? 'person' : 'people'}`
/** People who are new are ticked. From a phone nobody is, because family and friends are in there too. */
const startWith = (list: Checked[], fromPhone: boolean) =>
  new Set(
    fromPhone
      ? []
      : list.filter((each) => !each.impossible && !/^(Already|In this)/.test(each.remark ?? '')).map((each) => each.id),
  )

export default function PeopleImport() {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [saved, setSaved] = useState<{ people: ContactPerson[]; events: PeopleEvent[] } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [file, setFile] = useState<PeopleFile | null>(null)
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [country, setCountry] = useState(HOME_COUNTRY)
  const [eventId, setEventId] = useState('')
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      setSaved(await loadPeople())
    } catch (problem) {
      setLoadError(friendlyError(problem))
    }
  }, [])
  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  const list = useMemo(
    () => (file && mapping && saved ? checkPeople(file, mapping, country, eventId, saved.people) : []),
    [file, mapping, country, eventId, saved],
  )

  async function read(picked: File | undefined) {
    if (input.current) input.current.value = ''
    if (!picked || !saved) return
    setBusy('reading')
    setError(null)
    const result = await readPeopleFile(picked).catch(
      () => 'This file could not be read. Save it again as .xlsx or .csv.',
    )
    setBusy(null)
    if (typeof result === 'string') {
      setFile(null)
      return setError(result)
    }
    const guessed = guessColumns(result.headings)
    setFile(result)
    setMapping(guessed)
    setSearch('')
    setChosen(startWith(checkPeople(result, guessed, country, eventId, saved.people), result.fromPhone))
  }

  function remap(change: Partial<Mapping>, nextCountry = country) {
    const next = { ...mapping!, ...change }
    setMapping(next)
    // A number may turn out to be known once it is read the right way, so the ticks are set again.
    if (!file!.fromPhone) setChosen(startWith(checkPeople(file!, next, nextCountry, eventId, saved!.people), false))
  }

  const going = list.filter((each) => chosen.has(each.id) && !each.impossible)

  async function save() {
    setBusy('saving')
    setError(null)
    let done = 0
    for (let from = 0; from < going.length; from += BATCH) {
      const { error: problem } = await supabase()
        .from('people')
        .insert(going.slice(from, from + BATCH).map((each) => each.person))
      if (problem) {
        // Those already saved show up as such, so pressing the button again never saves them twice.
        await load()
        setChosen(new Set(going.slice(done).map((each) => each.id)))
        setBusy(null)
        return setError(`${done > 0 ? `${count(done)} saved, then it stopped. ` : ''}${friendlyError(problem)}`)
      }
      done += Math.min(BATCH, going.length - from)
    }
    navigate('/people', { state: { notice: `${count(done)} added.` } })
  }

  const header = (
    <div>
      <BackLink to="/people" label="People" />
      <PageHeader title="Import people" subtitle="From a spreadsheet, or from the contacts on a phone" />
    </div>
  )
  if (!saved) {
    return (
      <>
        {header}
        <Waiting error={loadError} retry={() => void load()} />
      </>
    )
  }

  const wanted = search.trim().toLowerCase()
  const shown = wanted
    ? list.filter(({ person }) =>
        `${person.full_name} ${person.phone ?? ''} ${person.email ?? ''}`.toLowerCase().includes(wanted),
      )
    : list
  const possible = shown.filter((each) => !each.impossible)
  const allTicked = possible.length > 0 && possible.every((each) => chosen.has(each.id))

  return (
    <>
      {header}
      {!file && (
        <Section title="Start with our file">
          <p>
            Download this Excel file, type one person on each line, then save it and upload it below. It works on a
            laptop and on a phone, in Excel or Google Sheets.
          </p>
          <a
            href="/elora-people.xlsx"
            download="Elora people.xlsx"
            className="pill mt-4 bg-blue-100 text-blue-700 transition-colors hover:bg-blue-200 dark:bg-blue-900 dark:text-blue-100 dark:hover:bg-blue-800"
          >
            <Download aria-hidden />
            Download the file
          </a>
          <p className="mt-3 text-sm text-muted dark:text-blue-200">
            The second tab shows an example. It is never uploaded. You can also use a list you already have.
          </p>
        </Section>
      )}
      <Section title="1. Upload your file">
        <input
          ref={input}
          type="file"
          accept={ACCEPTED}
          tabIndex={-1}
          aria-hidden
          className="hidden"
          onChange={(event) => void read(event.target.files?.[0])}
        />
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => input.current?.click()}
          className="flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-blue-300 font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:border-blue-700 dark:text-blue-200 dark:hover:bg-blue-950"
        >
          {busy === 'reading' ? (
            <Loading />
          ) : (
            <>
              <FileUp aria-hidden className="size-7" />
              {file ? 'Upload another file' : 'Upload a file'}
            </>
          )}
        </button>
        {error && (
          <div className="mt-4">
            <ErrorBox>{error}</ErrorBox>
          </div>
        )}
        {!file && (
          <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted dark:text-blue-200">
            <li>
              <strong>Excel:</strong> choose the .xlsx file. The first line must hold headings, such as Name and Phone.
            </li>
            <li>
              <strong>Google Sheets:</strong> on a laptop, press File, Download, then Microsoft Excel (.xlsx). On a
              phone, press the three dots, Share and export, then Save as Excel (.xlsx).
            </li>
            <li>
              <strong>Android phone:</strong> in the Contacts app, open the settings or Fix and manage, then Export to
              file. Choose the .vcf file here.
            </li>
            <li>
              <strong>iPhone:</strong> in Contacts, press Lists, hold a list, then Export. Save it to Files and choose
              it here.
            </li>
          </ul>
        )}
      </Section>
      {file && mapping && (
        <>
          <Section title="2. Check what is what">
            <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
              {!file.fromPhone &&
                columns.map(({ field, label }) => (
                  <Field key={field} label={label}>
                    <Select
                      value={String(mapping[field])}
                      onChange={(value) => remap({ [field]: Number(value) })}
                      options={[
                        { value: '-1', label: 'Not in this file' },
                        ...file.headings.map((heading, index) => ({
                          value: String(index),
                          label: heading || `Column ${index + 1}`,
                        })),
                      ]}
                    />
                  </Field>
                ))}
              <Field label="Country for numbers without a code" hint="Used for numbers such as 0803 123 4567.">
                <Select
                  value={country}
                  onChange={(value) => {
                    setCountry(value)
                    remap({}, value)
                  }}
                  options={countryOptions}
                />
              </Field>
              <Field label="Did they all come to one event?" optional>
                <Select
                  value={eventId}
                  onChange={setEventId}
                  options={[
                    { value: '', label: 'No' },
                    ...saved.events.map((event) => ({ value: event.id, label: event.name })),
                  ]}
                />
              </Field>
            </div>
          </Section>
          <Section title="3. Tick who to add" aside={`${showCount(going.length)} of ${showCount(list.length)}`}>
            {file.fromPhone && (
              <p className="mb-4">
                Nobody is ticked yet, because a phone also holds family and private contacts. Tick only the people you
                follow up.
              </p>
            )}
            <Field label="Search this file" hideLabel>
              <Input
                type="search"
                lead={<Search aria-hidden className="size-5" />}
                placeholder="Search this file"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
            {possible.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => {
                  const next = new Set(chosen)
                  for (const { id } of possible) {
                    if (allTicked) next.delete(id)
                    else next.add(id)
                  }
                  setChosen(next)
                }}
                className="mt-2 px-3!"
              >
                {allTicked ? 'Untick' : 'Tick'} {wanted ? 'these' : 'everyone'} ({showCount(possible.length)})
              </Button>
            )}
            {shown.length === 0 ? (
              <Empty>Nobody in this file matches.</Empty>
            ) : (
              <ul className="mt-2 divide-y divide-blue-100 dark:divide-blue-900">
                {shown.slice(0, SHOWN).map(({ id, person, remark, impossible }) => (
                  <li key={id}>
                    <label
                      className={`flex min-h-16 items-center gap-4 py-3 ${impossible ? 'opacity-70' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        disabled={impossible}
                        checked={chosen.has(id) && !impossible}
                        onChange={(event) => {
                          const next = new Set(chosen)
                          if (event.target.checked) next.add(id)
                          else next.delete(id)
                          setChosen(next)
                        }}
                        className="size-6 shrink-0 accent-blue-600"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium break-words">{person.full_name || 'No name'}</span>
                        <span className="block text-sm break-words text-muted dark:text-blue-200">
                          {[person.phone && showPhone(person.phone), person.email, person.city]
                            .filter(Boolean)
                            .join(' · ') || 'No phone or email'}
                        </span>
                        {remark && (
                          <span className="block text-sm font-medium text-brand-700 dark:text-brand-300">{remark}</span>
                        )}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {shown.length > SHOWN && (
              <p className="mt-3 text-sm text-muted dark:text-blue-200">
                The first {SHOWN} are shown. Search to find anyone else.
              </p>
            )}
            <Button
              busy={busy === 'saving'}
              disabled={going.length === 0 || busy !== null}
              onClick={() => void save()}
              className="mt-5 w-full sm:w-auto"
            >
              {going.length === 0 ? 'Tick someone first' : `Add ${count(going.length)}`}
            </Button>
          </Section>
        </>
      )}
    </>
  )
}
