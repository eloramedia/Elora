import {
  Crown,
  DatabaseBackup,
  Ellipsis,
  History,
  Lock,
  Link2,
  Mail,
  LockOpen,
  Pencil,
  Send,
  Table2,
} from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  Card,
  ConfirmDialog,
  ErrorBox,
  Field,
  IconBadge,
  IconButton,
  Input,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Select,
  StatusLabel,
} from '../components/ui.tsx'
import { ifNotThere, InviteFields, noInvite, roleOptions, sendInvite } from '../components/Invite.tsx'
import { useAuth } from '../lib/auth.tsx'
import { loadAll } from '../lib/load.ts'
import { roleName, showChoice, showDate, showMoney } from '../lib/format.ts'
import { personName } from '../lib/lookups.tsx'
import { friendlyError, manageTeam, NO_PERMISSION, supabase } from '../lib/supabase.ts'
import type { Role, TeamMember } from '../lib/types.ts'

const currencies = [
  { code: 'NGN', name: 'Nigerian Naira', symbol: '₦', locale: 'en-NG' },
  { code: 'USD', name: 'US Dollar', symbol: '$', locale: 'en-US' },
  { code: 'GBP', name: 'British Pound', symbol: '£', locale: 'en-GB' },
  { code: 'EUR', name: 'Euro', symbol: '€', locale: 'en-IE' },
  { code: 'GHS', name: 'Ghana Cedi', symbol: 'GH₵', locale: 'en-GH' },
]

const headingLook = 'text-xl font-bold tracking-tight'

interface Message {
  ok: boolean
  text: string
}
type Tell = (message: Message | null) => void

function InviteForm({ tell, onInvited }: { tell: Tell; onInvited: () => Promise<void> }) {
  const [invite, setInvite] = useState(noInvite)
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true)
    tell(null)
    const problem = await sendInvite(invite)
    // Even a half-finished invite can add someone to the list.
    await onInvited()
    setBusy(false)
    if (problem) return tell({ ok: false, text: problem })
    tell({
      ok: true,
      text: `Invite sent to ${invite.email.trim()} as ${showChoice(invite.role)}. They'll get an email to set their password. ${ifNotThere}`,
    })
    setInvite(noInvite)
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        void send()
      }}
    >
      <h2 className={headingLook}>Invite a team member</h2>
      <InviteFields invite={invite} onChange={(change) => setInvite((current) => ({ ...current, ...change }))} />
      <Button type="submit" busy={busy} icon={<Send aria-hidden className="size-5" />} className="w-full">
        Send invite
      </Button>
    </form>
  )
}

function CurrencyForm({ tell }: { tell: Tell }) {
  const { settings, reload } = useAuth()
  const saved = settings?.currency_code ?? 'NGN'
  const [code, setCode] = useState(saved)
  const [busy, setBusy] = useState(false)
  const chosen = currencies.find((currency) => currency.code === code) ?? currencies[0]
  const next = { currency_code: chosen.code, currency_symbol: chosen.symbol, locale: chosen.locale }

  async function save() {
    setBusy(true)
    tell(null)
    const { data, error } = await supabase().from('settings').update(next).eq('id', 1).select('id')
    if (!error && data.length > 0) await reload()
    setBusy(false)
    if (error) return tell({ ok: false, text: friendlyError(error) })
    tell(data.length > 0 ? { ok: true, text: 'Currency saved.' } : { ok: false, text: NO_PERMISSION })
  }

  return (
    <div className="space-y-5">
      <h2 className={headingLook}>Currency</h2>
      <Field
        label="Currency"
        hint={`Changes the symbol shown everywhere. Amounts are not converted. Example: ${showMoney(1250000, next)}`}
      >
        <Select
          value={code}
          onChange={setCode}
          options={currencies.map((currency) => ({
            value: currency.code,
            label: `${currency.name} (${currency.symbol})`,
          }))}
        />
      </Field>
      <Button variant="soft" busy={busy} disabled={code === saved} onClick={save} className="w-full">
        Save currency
      </Button>
    </div>
  )
}

function NameDialog({
  person,
  onClose,
  onSaved,
}: {
  person: TeamMember
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const first = person.full_name ?? ''
  const [name, setName] = useState(first)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!name.trim()) return setError('Enter a name.')
    setBusy(true)
    const { data, error: problem } = await supabase()
      .from('profiles')
      .update({ full_name: name.trim() })
      .eq('id', person.id)
      .select('id')
    if (problem || data.length === 0) {
      setBusy(false)
      return setError(problem ? friendlyError(problem) : NO_PERMISSION)
    }
    await onSaved()
  }

  return (
    <Modal
      title="Edit name"
      onClose={onClose}
      dirty={name !== first}
      locked={busy}
      onSubmit={save}
      footer={(close) => (
        <>
          <Button variant="secondary" onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" busy={busy} className="flex-2">
            Save changes
          </Button>
        </>
      )}
    >
      <Field label="Full name" required error={error ?? undefined}>
        <Input maxLength={80} autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} />
      </Field>
    </Modal>
  )
}

function Option({ icon, label, red, ...rest }: { icon: ReactNode; label: string; red?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="flex min-h-14 w-full items-center gap-4 rounded-2xl px-2 text-left font-medium transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
      {...rest}
    >
      <IconBadge tint={red ? 'red' : 'blue'} large>
        {icon}
      </IconBadge>
      {label}
    </button>
  )
}

export default function Admin() {
  const { user, profile, reload } = useAuth()
  const iAmSuper = profile?.super_admin === true
  const [superAdmins, setSuperAdmins] = useState<Set<string>>(new Set())
  const [crowning, setCrowning] = useState<TeamMember | null>(null)
  const [team, setTeam] = useState<TeamMember[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<Message | null>(null)
  const [menuFor, setMenuFor] = useState<TeamMember | null>(null)
  const [renaming, setRenaming] = useState<TeamMember | null>(null)
  const [removing, setRemoving] = useState<TeamMember | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [people, supers] = await Promise.all([
        loadAll<TeamMember>('profiles', 'id, full_name, email, role, active, created_at'),
        loadAll<{ user_id: string }>('super_admins', 'id, user_id'),
      ])
      setSuperAdmins(new Set(supers.map((row) => row.user_id)))
      people.sort((a, b) => Number(b.active) - Number(a.active) || personName(a).localeCompare(personName(b)))
      setTeam(people)
      setLoadError(null)
    } catch (problem) {
      setLoadError(friendlyError(problem))
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // The answer is at the top of the page, which may be out of sight.
  const tell: Tell = (next) => {
    setMessage(next)
    if (next) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function changeRole(person: TeamMember, role: Role) {
    setBusyId(person.id)
    setMessage(null)
    const { data, error } = await supabase().from('profiles').update({ role }).eq('id', person.id).select('id')
    await load()
    setBusyId(null)
    if (error || data.length === 0) return tell({ ok: false, text: error ? friendlyError(error) : NO_PERMISSION })
    tell({ ok: true, text: `${personName(person)} is now ${showChoice(role)}.` })
  }

  async function changeSuper(person: TeamMember) {
    const giving = !superAdmins.has(person.id)
    setBusyId(person.id)
    setMessage(null)
    const table = supabase().from('super_admins')
    const { data, error } = await (giving
      ? table.insert({ user_id: person.id }).select('id')
      : table.delete().eq('user_id', person.id).select('id'))
    await load()
    setBusyId(null)
    setCrowning(null)
    if (error || data.length === 0) return tell({ ok: false, text: error ? friendlyError(error) : NO_PERMISSION })
    tell({ ok: true, text: `${personName(person)} is ${giving ? 'now a super admin' : 'an admin again'}.` })
  }

  async function act(action: 'resend' | 'remove' | 'restore', person: TeamMember, done: string) {
    setBusyId(person.id)
    setMessage(null)
    const problem = await manageTeam({ action, user_id: person.id })
    await load()
    setBusyId(null)
    setRemoving(null)
    tell(problem ? { ok: false, text: problem } : { ok: true, text: done })
  }

  const nameOfRole = (person: TeamMember) => roleName({ role: person.role, super_admin: superAdmins.has(person.id) })

  function teamRow(person: TeamMember) {
    const me = person.id === user?.id
    const name = personName(person)
    const faded = person.active ? '' : 'opacity-60'
    return (
      <li
        key={person.id}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_11rem_2.75rem]"
      >
        <div className={`flex min-w-0 items-center gap-3 ${faded}`}>
          <IconBadge tint="blue" large>
            {name[0].toUpperCase()}
          </IconBadge>
          <div className="min-w-0">
            <p className="font-medium break-words">
              {name}
              {me && ' (you)'}
            </p>
            <p className="truncate text-sm text-muted dark:text-blue-200">{person.email}</p>
            <p className="text-sm text-muted dark:text-blue-200">Joined {showDate(person.created_at)}</p>
          </div>
        </div>
        <div className={me ? 'col-span-2' : 'order-last col-span-2 sm:order-none sm:col-span-1'}>
          {me ? (
            <p className="flex items-center gap-2 text-sm font-medium text-muted dark:text-blue-200">
              <Lock aria-hidden className="size-4 shrink-0" />
              {nameOfRole(person)}. You cannot change your own role
            </p>
          ) : !person.active ? (
            <StatusLabel status="No access" />
          ) : !iAmSuper || superAdmins.has(person.id) ? (
            <p className="text-sm font-medium">{nameOfRole(person)}</p>
          ) : (
            <Field label={`Role of ${name}`} hideLabel>
              <Select
                value={person.role}
                disabled={busyId === person.id}
                onChange={(role) => void changeRole(person, role as Role)}
                options={roleOptions}
              />
            </Field>
          )}
        </div>
        {!me && (
          <IconButton label={`Options for ${name}`} plain onClick={() => setMenuFor(person)}>
            <Ellipsis aria-hidden className="size-5" />
          </IconButton>
        )}
      </li>
    )
  }

  const firstName = removing ? personName(removing).split(/\s+/)[0] : ''
  return (
    <>
      <PageHeader
        title="Admin"
        actions={
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/admin/weekly-report"
              className="pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
            >
              <Mail aria-hidden className="size-5" />
              Weekly report
            </Link>
            <Link
              to="/admin/charts-link"
              className="pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
            >
              <Link2 aria-hidden className="size-5" />
              Charts link
            </Link>
            <Link
              to="/admin/google-sheet"
              className="pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
            >
              <Table2 aria-hidden className="size-5" />
              Google Sheet
            </Link>
            {iAmSuper && (
              <Link
                to="/admin/backup"
                className="pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
              >
                <DatabaseBackup aria-hidden className="size-5" />
                Full backup
              </Link>
            )}
            <Link
              to="/admin/activity"
              className="pill ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
            >
              <History aria-hidden className="size-5" />
              Activity log
            </Link>
          </div>
        }
      />
      {message && (message.ok ? <Notice>{message.text}</Notice> : <ErrorBox>{message.text}</ErrorBox>)}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-5 xl:order-last">
          <Card>
            <InviteForm tell={tell} onInvited={load} />
          </Card>
        </div>
        <Card className="min-w-0 xl:row-span-2">
          <h2 className={headingLook}>Team members{team && ` (${team.length})`}</h2>
          {loadError && (
            <div className="mt-4 space-y-4">
              <ErrorBox>{loadError}</ErrorBox>
              <Button variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          )}
          {!team && !loadError && <Loading />}
          {team && !iAmSuper && (
            <p className="mt-2 text-sm text-muted dark:text-blue-200">Only a super admin can change roles.</p>
          )}
          {team && <ul className="mt-2 divide-y divide-blue-100 dark:divide-blue-900">{team.map(teamRow)}</ul>}
        </Card>
        <Card className="min-w-0 xl:order-last xl:col-start-2">
          <CurrencyForm tell={tell} />
        </Card>
      </div>

      {menuFor && (
        <Modal
          title={personName(menuFor)}
          onClose={() => setMenuFor(null)}
          footer={(close) => (
            <Button variant="secondary" onClick={close} className="flex-1">
              Cancel
            </Button>
          )}
        >
          <p className="-mt-2 mb-3 text-center text-sm break-words text-muted dark:text-blue-200">
            {nameOfRole(menuFor)} · {menuFor.email}
          </p>
          <Option
            icon={<Pencil />}
            label="Edit name"
            onClick={() => {
              setRenaming(menuFor)
              setMenuFor(null)
            }}
          />
          {menuFor.active ? (
            <>
              <Option
                icon={<Send />}
                label="Resend invite"
                onClick={() => {
                  setMenuFor(null)
                  void act(
                    'resend',
                    menuFor,
                    `A new email is on its way to ${menuFor.email}. If it isn't there in a few minutes, ask them to look in junk or spam.`,
                  )
                }}
              />
              {iAmSuper && menuFor.role === 'admin' && (
                <Option
                  icon={<Crown />}
                  label={superAdmins.has(menuFor.id) ? 'Take away super admin' : 'Make super admin'}
                  onClick={() => {
                    setCrowning(menuFor)
                    setMenuFor(null)
                  }}
                />
              )}
              {/* A super admin is made an ordinary admin first. */}
              {!superAdmins.has(menuFor.id) && (
                <Option
                  red
                  icon={<Lock />}
                  label="Remove access"
                  onClick={() => {
                    setRemoving(menuFor)
                    setMenuFor(null)
                  }}
                />
              )}
            </>
          ) : (
            <Option
              icon={<LockOpen />}
              label="Restore access"
              onClick={() => {
                setMenuFor(null)
                void act('restore', menuFor, `${personName(menuFor)} has access again.`)
              }}
            />
          )}
        </Modal>
      )}
      {renaming && (
        <NameDialog
          person={renaming}
          onClose={() => setRenaming(null)}
          onSaved={async () => {
            await Promise.all([load(), reload()])
            setRenaming(null)
            tell({ ok: true, text: 'Saved.' })
          }}
        />
      )}
      {crowning && (
        <ConfirmDialog
          title={
            superAdmins.has(crowning.id)
              ? `Make ${personName(crowning)} an ordinary admin?`
              : `Make ${personName(crowning)} a super admin?`
          }
          message={
            superAdmins.has(crowning.id)
              ? 'They stay an admin, but can no longer change roles.'
              : 'They can change everyone’s role, and choose other super admins. That includes taking this right away from you.'
          }
          action={superAdmins.has(crowning.id) ? 'Make ordinary admin' : 'Make super admin'}
          busy={busyId === crowning.id}
          onConfirm={() => void changeSuper(crowning)}
          onCancel={() => setCrowning(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove ${firstName}'s access?`}
          message="They will be logged out and can't come back unless you restore it. Their past records stay."
          action="Remove access"
          busy={busyId === removing.id}
          onConfirm={() => void act('remove', removing, `${personName(removing)} no longer has access.`)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  )
}
