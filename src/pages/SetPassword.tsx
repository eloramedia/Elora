import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthScreen from '../components/AuthScreen.tsx'
import { Button, ErrorBox, Field, Input, PasswordInput } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { emailLink, emailLinkFailed, friendlyError, supabase, type EmailLink } from '../lib/supabase.ts'
import { SHORTEST_PASSWORD } from '../lib/types.ts'

// Kept outside the page, so going back to it does not offer a code that was already handed over.
let waitingLink = emailLink

/** Uses the code only when the person presses the button. Nothing may use it just by opening the page. */
function OpenLink({ link, onDone }: { link: EmailLink; onDone: (worked: boolean) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const invited = link.type === 'invite'

  async function open() {
    setBusy(true)
    setError(null)
    const { error: problem } = await supabase().auth.verifyOtp(link)
    setBusy(false)
    if (!problem) onDone(true)
    else if (problem.code === 'otp_expired') onDone(false)
    else setError(friendlyError(problem))
  }

  return (
    <AuthScreen title={invited ? "You're invited" : 'Reset your password'}>
      <p>
        {invited
          ? 'Press the button to join Elora Media Tracker, then add your name and a password.'
          : 'Press the button, then choose a new password.'}
      </p>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Button busy={busy} className="w-full" onClick={open}>
        Continue
      </Button>
    </AuthScreen>
  )
}

export default function SetPassword() {
  const [link, setLink] = useState(waitingLink)
  const [linkFailed, setLinkFailed] = useState(emailLinkFailed)

  const { user, profile, needsPassword, saveName } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (link) {
    return (
      <OpenLink
        link={link}
        onDone={(worked) => {
          waitingLink = null
          setLink(null)
          setLinkFailed(!worked)
          // Takes the used code out of the address.
          navigate('/set-password', { replace: true })
        }}
      />
    )
  }

  // Someone already let in by their first invite link can still finish, even if a second link failed.
  if (!user || (linkFailed && !needsPassword)) {
    return (
      <AuthScreen title="This link no longer works">
        <ErrorBox>
          This link has expired or was already used. Ask your admin for a new invite, or use Forgot password on the
          login page.
        </ErrorBox>
        <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>
          Go to login page
        </Button>
      </AuthScreen>
    )
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (password.length < SHORTEST_PASSWORD) return setError(`Use at least ${SHORTEST_PASSWORD} characters.`)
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
        <Field label="New password" hint={`At least ${SHORTEST_PASSWORD} characters`}>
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
