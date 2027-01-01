import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import AuthScreen from '../components/AuthScreen.tsx'
import InstallBar from '../components/InstallBar.tsx'
import { Button, ErrorBox, Field, Input, Notice, PasswordInput } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { friendlyError, KEYS_MISSING_MESSAGE, keysMissing, supabase } from '../lib/supabase.ts'

type Mode = 'login' | 'forgot' | 'sent'

export default function Login() {
  const { user } = useAuth()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/'
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (user) return <Navigate to={from} replace />

  function show(next: Mode) {
    setMode(next)
    setError(null)
  }

  async function run(task: () => Promise<{ error: unknown }>, onSuccess?: () => void) {
    setBusy(true)
    setError(null)
    const { error: problem } = await task()
    setBusy(false)
    if (problem) setError(friendlyError(problem))
    else onSuccess?.()
  }

  function logIn(event: FormEvent) {
    event.preventDefault()
    void run(() => supabase().auth.signInWithPassword({ email: email.trim(), password }))
  }

  function sendLink(event: FormEvent) {
    event.preventDefault()
    void run(
      () =>
        supabase().auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/set-password`,
        }),
      () => show('sent'),
    )
  }

  const emailField = (
    <Field label="Email">
      <Input
        type="email"
        required
        autoComplete="username"
        autoCapitalize="none"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
    </Field>
  )

  if (mode === 'sent') {
    return (
      <AuthScreen title="Check your email">
        <Notice>If that email has an account, a reset link is on its way.</Notice>
        <Button variant="secondary" className="w-full" onClick={() => show('login')}>
          Back to log in
        </Button>
      </AuthScreen>
    )
  }

  if (mode === 'forgot') {
    return (
      <AuthScreen title="Forgot password?">
        <form onSubmit={sendLink} className="space-y-5">
          {emailField}
          {error && <ErrorBox>{error}</ErrorBox>}
          <Button type="submit" busy={busy} disabled={keysMissing} className="w-full">
            Send reset link
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => show('login')}>
            Back to log in
          </Button>
        </form>
      </AuthScreen>
    )
  }

  return (
    <AuthScreen title="Elora Media Tracker" cardTitle="Welcome back" subtitle="Log in to continue" top={<InstallBar />}>
      <form onSubmit={logIn} className="space-y-5">
        {keysMissing && <ErrorBox>{KEYS_MISSING_MESSAGE}</ErrorBox>}
        {emailField}
        <Field label="Password">
          <PasswordInput
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" busy={busy} disabled={keysMissing} className="w-full">
          Log in
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => show('forgot')}>
          Forgot password?
        </Button>
      </form>
    </AuthScreen>
  )
}
