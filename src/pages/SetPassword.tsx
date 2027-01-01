import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthScreen from '../components/AuthScreen.tsx'
import { Button, ErrorBox, Field, Input, PasswordInput } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { emailLinkFailed, friendlyError, supabase } from '../lib/supabase.ts'

// The owner chose 6 in place of the 10 in the spec. Supabase enforces the same number.
const SHORTEST = 6

export default function SetPassword() {
  const { user, profile, needsPassword, saveName } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Someone already let in by their first invite link can still finish, even if a second link failed.
  if (!user || (emailLinkFailed && !needsPassword)) {
    return (
      <AuthScreen title="This link no longer works">
        <ErrorBox>
          This link has expired or was already used. Ask your admin for a new invite, or use Forgot password on the login
          page.
        </ErrorBox>
        <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>
          Go to login page
        </Button>
      </AuthScreen>
    )
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (password.length < SHORTEST) return setError(`Use at least ${SHORTEST} characters.`)
    if (password !== repeat) return setError("The two passwords don't match.")
    setBusy(true)
    setError(null)
    if (needsPassword) {
      const nameProblem = await saveName(name)
      if (nameProblem) {
        setBusy(false)
        return setError(nameProblem)
      }
    }
    const { error: problem } = await supabase().auth.updateUser({ password, data: { password_set: true } })
    setBusy(false)
    if (problem) setError(friendlyError(problem))
    else navigate('/', { replace: true })
  }

  return (
    <AuthScreen title={needsPassword ? 'Create your profile' : 'Set your password'}>
      <form onSubmit={save} className="space-y-5">
        {/* Tells password managers which account this password belongs to. */}
        <input type="email" autoComplete="username" value={user.email ?? ''} readOnly hidden />
        {needsPassword && (
          <Field label="Your name" hint="Shown in the app and beside what you add">
            <Input
              required
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        )}
        <Field label="New password" hint={`At least ${SHORTEST} characters`}>
          <PasswordInput
            required
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Repeat new password">
          <PasswordInput
            required
            autoComplete="new-password"
            value={repeat}
            onChange={(event) => setRepeat(event.target.value)}
          />
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" busy={busy} className="w-full">
          Save password
        </Button>
      </form>
    </AuthScreen>
  )
}
