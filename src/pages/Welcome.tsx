import { useState, type FormEvent } from 'react'
import AuthScreen from '../components/AuthScreen.tsx'
import { Button, ErrorBox, Field, Input } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'

/** Shown once, to a person whose login has no name yet. */
export default function Welcome() {
  const { saveName } = useAuth()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setError(await saveName(name))
    setBusy(false)
  }

  return (
    <AuthScreen title="What's your name?" subtitle="The app uses it to greet you and to show what you added.">
      <form onSubmit={save} className="space-y-5">
        <Field label="Your name">
          <Input
            required
            autoComplete="name"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" busy={busy} className="w-full">
          Continue
        </Button>
      </form>
    </AuthScreen>
  )
}
