import { useState, type ReactNode } from 'react'
import { useAuth } from '../lib/auth.tsx'
import { showChoice } from '../lib/format.ts'
import { personName, useLookups, type Person } from '../lib/lookups.tsx'
import { manageTeam, supabase } from '../lib/supabase.ts'
import type { Role } from '../lib/types.ts'
import { Button, ErrorBox, Field, Input, Modal, Select } from './ui.tsx'

const roleHelp: Record<Role, string> = {
  admin: 'Everything, and can invite people. Cannot change roles',
  finance: 'All money records: view and edit',
  member: 'Adds entries, edits only their own',
  viewer: 'Read-only reports, no receipts',
  follow_up: 'Only the People records. Sees no money, events or videos',
}
export const roleOptions = (Object.keys(roleHelp) as Role[]).map((role) => ({ value: role, label: showChoice(role) }))
/** Only a super admin can make someone an admin. */
const withoutAdmin = roleOptions.filter((option) => option.value !== 'admin')

export interface Invite {
  email: string
  name: string
  role: Role
}
export const noInvite: Invite = { email: '', name: '', role: 'member' }

/** What to do while waiting, because an invite can land in junk and nobody is told. */
export const ifNotThere =
  "If it isn't in their inbox in a few minutes, ask them to look in junk or spam. You can send it again under Admin."

/** Gives back a message if the invite could not be sent. */
export async function sendInvite({ email, name, role }: Invite): Promise<string | null> {
  // The invite service knows the first four roles. A follow-up person is invited as a member, who sees nothing of
  // others, and gets the right role straight after, long before they can open the email.
  const first = role === 'follow_up' ? 'member' : role
  const problem = await manageTeam({ action: 'invite', email: email.trim(), full_name: name.trim(), role: first })
  if (problem || first === role) return problem
  const { data, error } = await supabase()
    .from('profiles')
    .update({ role })
    .eq('email', email.trim().toLowerCase())
    .select('id')
  return error || data.length === 0
    ? 'The invite was sent, but their role is still Member. A super admin can change it to Follow-up team under Admin.'
    : null
}

interface InviteFieldsProps {
  invite: Invite
  onChange: (change: Partial<Invite>) => void
  errors?: Partial<Record<'email' | 'name', string>>
  /** Takes the place of the name and role when they are not needed. */
  instead?: ReactNode
}

export function InviteFields({ invite, onChange, errors = {}, instead }: InviteFieldsProps) {
  const { profile } = useAuth()
  return (
    <>
      <Field label="Email" required error={errors.email}>
        <Input
          type="email"
          autoComplete="off"
          value={invite.email}
          onChange={(event) => onChange({ email: event.target.value })}
        />
      </Field>
      {instead || (
        <>
          <Field label="Full name" required hint="They can change it when they join." error={errors.name}>
            <Input
              autoComplete="off"
              maxLength={80}
              pattern=".*\S.*"
              title="Enter a name"
              value={invite.name}
              onChange={(event) => onChange({ name: event.target.value })}
            />
          </Field>
          <Field label="Role" hint={roleHelp[invite.role]}>
            <Select
              value={invite.role}
              onChange={(role) => onChange({ role: role as Role })}
              options={profile?.super_admin ? roleOptions : withoutAdmin}
            />
          </Field>
        </>
      )}
    </>
  )
}

/** Invites someone from inside another form, then hands over who it was. */
export function InviteDialog({
  name,
  onClose,
  onInvited,
}: {
  name: string
  onClose: () => void
  /** `sentTo` is left out when the person was already on the list and no email went out. */
  onInvited: (id: string | undefined, sentTo?: string) => void
}) {
  const { people, refresh } = useLookups()
  const [invite, setInvite] = useState<Invite>({ ...noInvite, name })
  const [errors, setErrors] = useState<InviteFieldsProps['errors']>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const email = invite.email.trim().toLowerCase()
  // The list also gains the new person just before this closes, which is not worth a message.
  const known = !sending && people.find((person) => person.email?.toLowerCase() === email)

  async function resend(person: Person) {
    setBusy(true)
    setFailure(null)
    const problem = await manageTeam({ action: 'resend', user_id: person.id })
    setBusy(false)
    if (problem) setFailure(problem)
    else onInvited(person.id, email)
  }

  async function send() {
    if (known) return
    const wrong = {
      ...(/^\S+@\S+\.\S+$/.test(invite.email.trim()) ? {} : { email: 'Enter their email address.' }),
      ...(invite.name.trim() ? {} : { name: 'Enter their name.' }),
    }
    setErrors(wrong)
    setFailure(null)
    if (Object.keys(wrong).length > 0) return
    setBusy(true)
    setSending(true)
    const problem = await sendInvite(invite)
    const names = await refresh().catch(() => null)
    if (problem) {
      setBusy(false)
      setSending(false)
      return setFailure(problem)
    }
    onInvited(names?.people.find((person) => person.email?.toLowerCase() === email)?.id, email)
  }

  return (
    <Modal
      title="Invite a team member"
      onClose={onClose}
      onSubmit={() => void send()}
      dirty={invite.email !== '' || invite.name !== name}
      locked={busy}
      footer={(close) => (
        <>
          <Button variant="secondary" disabled={busy} onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={Boolean(known)} className="flex-2">
            Send invite
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <InviteFields
          invite={invite}
          errors={errors}
          onChange={(change) => {
            setInvite((current) => ({ ...current, ...change }))
            setErrors(Object.fromEntries(Object.entries(errors ?? {}).filter(([name]) => !(name in change))))
          }}
          instead={
            known && (
              <div role="status" className="space-y-3 rounded-2xl bg-blue-50 p-4 dark:bg-blue-950">
                <p className="font-medium">
                  {personName(known)} is already on your team list with this email, so they don't need a new invite.
                  {!known.active && ' Their access is switched off. Restore it under Admin first.'}
                </p>
                {known.active && (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="soft" disabled={busy} onClick={() => onInvited(known.id)}>
                      Select them
                    </Button>
                    <Button variant="secondary" busy={busy} onClick={() => void resend(known)}>
                      Send the email again
                    </Button>
                  </div>
                )}
              </div>
            )
          }
        />
        {failure && <ErrorBox>{failure}</ErrorBox>}
      </div>
    </Modal>
  )
}
