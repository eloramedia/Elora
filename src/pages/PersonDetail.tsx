import { Mail, MessageCircle, Pencil, Phone, Plus, Trash2, Users, UserX } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import EntryLine from '../components/EntryLine.tsx'
import FollowUp, { FollowUpField, saveFollowUp } from '../components/FollowUp.tsx'
import Message from '../components/Message.tsx'
import PersonForm from '../components/PersonForm.tsx'
import Section from '../components/Section.tsx'
import {
  Button,
  ConfirmDialog,
  ErrorBox,
  Field,
  IconButton,
  Modal,
  Notice,
  PageHeader,
  Select,
  TextArea,
} from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { showChoice, showDate, today } from '../lib/format.ts'
import { useLookups } from '../lib/lookups.tsx'
import {
  linksTo,
  loadPeople,
  methodNames,
  type Contact,
  type ContactPerson,
  type Method,
  type PeopleEvent,
} from '../lib/people.ts'
import { countryName, showPhone } from '../lib/phone.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'

const icons: Record<Method, ReactNode> = {
  whatsapp: <MessageCircle aria-hidden className="size-5" />,
  call: <Phone aria-hidden className="size-5" />,
  email: <Mail aria-hidden className="size-5" />,
  in_person: <Users aria-hidden className="size-5" />,
}

interface Loaded {
  people: ContactPerson[]
  events: PeopleEvent[]
  contacts: Contact[]
}

function ContactDialog({
  person,
  first,
  opened,
  onClose,
  onSaved,
}: {
  person: ContactPerson
  first: Method
  /** True when this follows a press on WhatsApp, Call or Email. */
  opened: boolean
  onClose: () => void
  onSaved: (reminderProblem: string | null) => void
}) {
  const [method, setMethod] = useState<Method>(first)
  const [note, setNote] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (again && again <= today()) return setError('Choose tomorrow or a later day to contact them again.')
    setBusy(true)
    const { error: problem } = await supabase()
      .from('people_contacts')
      .insert({ person_id: person.id, method, note: note.trim() || null })
    // The contact itself is saved by now, so a second try must not save it twice.
    const failed = !problem && again ? await saveFollowUp(person.id, again) : null
    setBusy(false)
    if (problem) setError(friendlyError(problem))
    else onSaved(failed)
  }

  return (
    <Modal
      title={opened ? `Did you reach ${person.full_name}?` : 'Note a contact'}
      onClose={onClose}
      dirty={note.trim() !== '' || again !== ''}
      locked={busy}
      onSubmit={() => void save()}
      footer={(close) => (
        <>
          <Button variant="secondary" disabled={busy} onClick={close} className="flex-1">
            {opened ? 'Not yet' : 'Cancel'}
          </Button>
          <Button type="submit" busy={busy} className="flex-2">
            {opened ? 'Yes, save it' : 'Save'}
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <Field label="How">
          <Select
            value={method}
            onChange={(value) => setMethod(value as Method)}
            options={(Object.keys(methodNames) as Method[]).map((value) => ({ value, label: methodNames[value] }))}
          />
        </Field>
        <Field label="What was said" optional>
          <TextArea
            maxLength={2000}
            placeholder="Example: She will come on Sunday. Call again next week."
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </Field>
        <FollowUpField value={again} onChange={setAgain} optional />
        {error && <ErrorBox>{error}</ErrorBox>}
      </div>
    </Modal>
  )
}

export default function PersonDetail() {
  const { id = '' } = useParams()
  const { user, profile } = useAuth()
  const { nameOf, refresh } = useLookups()
  const navigate = useNavigate()
  const { state } = useLocation() as { state: { notice?: string; next?: boolean } | null }
  const [data, setData] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null)
  const [contacting, setContacting] = useState<{ method: Method; opened: boolean } | null>(null)
  const [removing, setRemoving] = useState<Contact | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const [all, { data: contacts, error: problem }] = await Promise.all([
        loadPeople(),
        supabase()
          .from('people_contacts')
          .select('id, method, note, contacted_at, created_by')
          .eq('person_id', id)
          .order('contacted_at', { ascending: false })
          .returns<Contact[]>(),
        refresh(),
      ])
      if (problem) throw problem
      setData({ ...all, contacts })
    } catch (problem) {
      setError(friendlyError(problem))
    }
  }, [id, refresh])
  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  const back = <BackLink to="/people" label="People" />
  if (!data) {
    return (
      <>
        {back}
        <Waiting error={error} retry={() => void load()} />
      </>
    )
  }
  const person = data.people.find((each) => each.id === id)
  if (!person) return <Message icon={UserX} title="Person not found." text="They may have been deleted." />

  async function remove() {
    setBusy(true)
    const { data: gone, error: problem } = await supabase().from('people').delete().eq('id', id).select('id')
    setBusy(false)
    setDialog(null)
    if (problem || gone.length === 0) {
      return setMessage({ ok: false, text: problem ? friendlyError(problem) : 'Only an admin can delete a person.' })
    }
    navigate('/people', { replace: true, state: { notice: `${person!.full_name} is deleted.` } })
  }

  async function removeContact(contact: Contact) {
    setBusy(true)
    const { error: problem } = await supabase().from('people_contacts').delete().eq('id', contact.id)
    if (!problem) await load()
    setBusy(false)
    setRemoving(null)
    setMessage(problem ? { ok: false, text: friendlyError(problem) } : { ok: true, text: 'Deleted.' })
  }

  const links = linksTo(person)
  const details: [string, ReactNode][] = [
    ['Phone', person.phone && showPhone(person.phone)],
    ['WhatsApp', person.whatsapp && person.whatsapp !== person.phone && showPhone(person.whatsapp)],
    ['Email', person.email],
    ['City', person.city],
    ['Country', countryName(person.country)],
    ['How they found you', person.found_through && showChoice(person.found_through)],
    [
      'Events',
      data.events
        .filter((event) => person.event_ids.includes(event.id))
        .map((event) => `${event.name}, ${showDate(event.event_date)}`)
        .join('\n'),
    ],
    ['Books', person.books.join('\n')],
    ['How they feel', person.feelings.map(showChoice).join(', ')],
    [
      'Added',
      `${showDate(person.created_at)}${person.created_by ? ` by ${nameOf('person', person.created_by) ?? 'someone who left'}` : ''}`,
    ],
  ]

  return (
    <>
      <div>
        {back}
        <PageHeader
          title={person.full_name}
          subtitle={[person.city, countryName(person.country)].filter(Boolean).join(', ') || undefined}
          actions={
            <div className="flex flex-wrap gap-2.5">
              <Button
                variant="secondary"
                icon={<Pencil aria-hidden className="size-4.5" />}
                onClick={() => setDialog('edit')}
              >
                Edit
              </Button>
              {profile?.role === 'admin' && (
                <Button
                  variant="secondary"
                  icon={<Trash2 aria-hidden className="size-4.5" />}
                  onClick={() => setDialog('delete')}
                >
                  Delete
                </Button>
              )}
            </div>
          }
        />
      </div>
      {message ? (
        message.ok ? (
          <Notice>{message.text}</Notice>
        ) : (
          <ErrorBox>{message.text}</ErrorBox>
        )
      ) : (
        state?.notice && (
          <Notice>
            {state.notice}
            {state.next && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={() => navigate('/people', { state: { add: true } })}
                  className="min-h-11 font-medium underline underline-offset-4"
                >
                  Add another person
                </button>
              </>
            )}
          </Notice>
        )
      )}
      {links.length > 0 ? (
        <div className="grid gap-2.5 min-[420px]:grid-cols-3 lg:max-w-2xl">
          {links.map(({ method, href }) => (
            <a
              key={method}
              href={href}
              {...(method === 'whatsapp' ? { target: '_blank', rel: 'noreferrer' } : {})}
              onClick={() => setContacting({ method, opened: true })}
              className={`pill text-white transition active:scale-[0.96] ${
                method === 'whatsapp' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {icons[method]}
              {methodNames[method]}
            </a>
          ))}
        </div>
      ) : (
        <Notice info>No phone number or email yet. Press Edit to add one.</Notice>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Section title="Details">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-3">
            {details
              .filter(([, value]) => value)
              .map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-sm text-muted dark:text-blue-200">{label}</dt>
                  <dd className="font-medium break-words whitespace-pre-line">{value}</dd>
                </div>
              ))}
          </dl>
        </Section>
        <div className="space-y-5">
          <FollowUp
            person={person}
            onChanged={(text) => {
              setMessage({ ok: true, text })
              void load()
            }}
          />
          <Section title="Notes">
            <p className="break-words whitespace-pre-wrap">
              {person.notes ?? 'No notes yet. Press Edit to write one.'}
            </p>
          </Section>
          <Section title="Contact history">
            {data.contacts.length === 0 ? (
              <p className="text-muted dark:text-blue-200">Nobody has contacted them yet.</p>
            ) : (
              <ul className="divide-y divide-blue-100 dark:divide-blue-900">
                {data.contacts.map((contact) => (
                  <li key={contact.id} className="flex items-start gap-2 py-3.5 first:pt-0">
                    <div className="min-w-0 flex-1">
                      <EntryLine
                        badge={icons[contact.method]}
                        tint="blue"
                        title={methodNames[contact.method]}
                        line={`${showDate(contact.contacted_at)} · ${
                          contact.created_by
                            ? (nameOf('person', contact.created_by) ?? 'Someone who left')
                            : 'Someone who left'
                        }`}
                      />
                      {contact.note && <p className="mt-2 text-sm break-words whitespace-pre-wrap">{contact.note}</p>}
                    </div>
                    {(profile?.role === 'admin' || contact.created_by === user?.id) && (
                      <IconButton
                        label={`Delete the contact of ${showDate(contact.contacted_at)}`}
                        plain
                        onClick={() => setRemoving(contact)}
                      >
                        <Trash2 aria-hidden className="size-4.5" />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Button
              variant="soft"
              icon={<Plus aria-hidden className="size-5" />}
              onClick={() => setContacting({ method: 'call', opened: false })}
              className="mt-4"
            >
              Note a contact
            </Button>
          </Section>
        </div>
      </div>
      {dialog === 'edit' && (
        <PersonForm
          person={person}
          people={data.people}
          events={data.events}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            setMessage({ ok: true, text: 'Saved.' })
            void load()
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          title={`Delete ${person.full_name}?`}
          message="Their details, notes and contact history go too. An admin can bring them back for 30 days, from Recently deleted."
          action="Delete"
          busy={busy}
          onConfirm={() => void remove()}
          onCancel={() => setDialog(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title="Delete this contact?"
          message="You can bring it back for 30 days, from Recently deleted."
          action="Delete"
          busy={busy}
          onConfirm={() => void removeContact(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
      {contacting && (
        <ContactDialog
          person={person}
          first={contacting.method}
          opened={contacting.opened}
          onClose={() => setContacting(null)}
          onSaved={(problem) => {
            setContacting(null)
            setMessage(
              problem
                ? { ok: false, text: `The contact is saved, but not the reminder. ${problem}` }
                : { ok: true, text: 'Contact saved.' },
            )
            void load()
          }}
        />
      )}
    </>
  )
}
