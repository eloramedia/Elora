import { useState } from 'react'
import { showChoice } from '../lib/format.ts'
import { useLookups } from '../lib/lookups.tsx'
import { manageTeam } from '../lib/supabase.ts'
import type { Role } from '../lib/types.ts'
import { Button, ErrorBox, Field, Input, Modal, Select } from './ui.tsx'

const roleHelp: Record<Role, string> = {
  admin: 'Everything, including users and roles',
  finance: 'All money records: view and edit',
  member: 'Adds entries, edits only their own',
  viewer: 'Read-only reports, no receipts',
}
export const roleOptions = (Object.keys(roleHelp) as Role[]).map((role) => ({ value: role, label: showChoice(role) }))

export interface Invite {
  email: string
  name: string
  role: Role
}
export const noInvite: Invite = { email: '', name: '', role: 'member' }

/** Gives back a message if the invite could not be sent. */
export const sendInvite = ({ email, name, role }: Invite) =>
  manageTeam({ action: 'invite', email: email.trim(), full_name: name.trim(), role })

interface InviteFieldsProps {
  invite: Invite
  onChange: (change: Partial<Invite>) => void
  errors?: Partial<Record<'email' | 'name', string>>
}

export function InviteFields({ invite, onChange, errors = {} }: InviteFieldsProps) {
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
        <Select value={invite.role} onChange={(role) => onChange({ role: role as Role })} options={roleOptions} />
      </Field>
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
  onInvited: (id: string | undefined) => void
}) {
  const { refresh } = useLookups()
  const [invite, setInvite] = useState<Invite>({ ...noInvite, name })
  const [errors, setErrors] = useState<InviteFieldsProps['errors']>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function send() {
    const wrong = {
      ...(/^\S+@\S+\.\S+$/.test(invite.email.trim()) ? {} : { email: 'Enter their email address.' }),
      ...(invite.name.trim() ? {} : { name: 'Enter their name.' }),
    }
    setErrors(wrong)
    setFailure(null)
    if (Object.keys(wrong).length > 0) return
    setBusy(true)
    const problem = await sendInvite(invite)
    const wanted = invite.email.trim().toLowerCase()
    const names = await refresh().catch(() => null)
    if (problem) {
      setBusy(false)
      return setFailure(problem)
    }
    onInvited(names?.people.find((person) => person.email?.toLowerCase() === wanted)?.id)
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
          <Button type="submit" busy={busy} className="flex-2">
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
        />
        {failure && <ErrorBox>{failure}</ErrorBox>}
      </div>
    </Modal>
  )
}
