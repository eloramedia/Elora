import { LogOut } from 'lucide-react'
import { useState } from 'react'
import AuthScreen from '../components/AuthScreen.tsx'
import { Button, ErrorBox } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'

export default function NoAccess() {
  const { logOut } = useAuth()
  const [error, setError] = useState<string | null>(null)
  return (
    <AuthScreen title="You don't have access">
      <p>Your account is not switched on. Ask an Elora admin to help.</p>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Button
        variant="secondary"
        className="w-full"
        icon={<LogOut aria-hidden className="size-5" />}
        onClick={async () => setError(await logOut())}
      >
        Log out
      </Button>
    </AuthScreen>
  )
}
