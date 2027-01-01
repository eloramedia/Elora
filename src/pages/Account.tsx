import { LogOut, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Button,
  Card,
  ErrorBox,
  Field,
  IconBadge,
  Input,
  Notice,
  PageHeader,
  PasswordInput,
} from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { showChoice } from '../lib/format.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import { SHORTEST_PASSWORD } from '../lib/types.ts'

interface Result {
  ok: boolean
  text: string
}

function ResultBox({ result }: { result: Result | null }) {
  if (!result) return null
  return result.ok ? <Notice>{result.text}</Notice> : <ErrorBox>{result.text}</ErrorBox>
}

function NameForm() {
  const { profile, saveName } = useAuth()
  const [name, setName] = useState(profile?.full_name ?? '')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  return (
    <form
      className="space-y-5"
      onSubmit={async (event) => {
        event.preventDefault()
        setBusy(true)
        const problem = await saveName(name)
        setBusy(false)
        setResult(problem ? { ok: false, text: problem } : { ok: true, text: 'Saved.' })
      }}
    >
      <Field label="Name">
        <Input
          required
          autoComplete="name"
          maxLength={80}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setResult(null)
          }}
        />
      </Field>
      <ResultBox result={result} />
      <Button type="submit" variant="secondary" busy={busy}>
        Save name
      </Button>
    </form>
  )
}

function PasswordForm({ email }: { email: string }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const fail = (text: string) => setResult({ ok: false, text })

  async function save() {
    if (password.length < SHORTEST_PASSWORD) return fail(`Use at least ${SHORTEST_PASSWORD} characters.`)
    if (password !== repeat) return fail("The two passwords don't match.")
    setBusy(true)
    setResult(null)
    // Signing in again proves that the person at the screen knows the current password.
    const check = await supabase().auth.signInWithPassword({ email, password: current })
    if (check.error) {
      setBusy(false)
      return fail(
        check.error.code === 'invalid_credentials' ? 'Your current password is wrong.' : friendlyError(check.error),
      )
    }
    const { error } = await supabase().auth.updateUser({ password, data: { password_set: true } })
    setBusy(false)
    if (error) return fail(friendlyError(error))
    setCurrent('')
    setPassword('')
    setRepeat('')
    setResult({ ok: true, text: 'Saved.' })
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Field label="Current password">
        <PasswordInput
          required
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
        />
      </Field>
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
      <ResultBox result={result} />
      <Button type="submit" busy={busy} className="w-full">
        Change password
      </Button>
    </form>
  )
}

const linkLook =
  'inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300'

export default function Account() {
  const { profile, logOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  if (!profile) return null
  const email = profile.email ?? ''
  const name = profile.full_name?.trim() || email
  return (
    <>
      <PageHeader title="My account" />
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <Card className="space-y-6">
            <div className="flex items-center gap-4">
              <IconBadge tint="blue" large>
                {name[0]?.toUpperCase()}
              </IconBadge>
              <div className="min-w-0">
                <p className="font-extrabold break-words">{name}</p>
                <p className="text-sm break-words text-muted dark:text-blue-200">
                  {showChoice(profile.role)} · {email}
                </p>
              </div>
            </div>
            <NameForm />
          </Card>
          <div className="flex flex-wrap gap-3">
            <Link to="/install" className={linkLook}>
              <Smartphone aria-hidden className="size-5" />
              Install the app
            </Link>
            <button type="button" className={linkLook} onClick={async () => setError(await logOut())}>
              <LogOut aria-hidden className="size-5" />
              Log out
            </button>
          </div>
        </div>
        <Card className="min-w-0 space-y-5">
          <h2 className="text-xl font-extrabold tracking-tight">Change password</h2>
          <PasswordForm email={email} />
        </Card>
      </div>
    </>
  )
}
