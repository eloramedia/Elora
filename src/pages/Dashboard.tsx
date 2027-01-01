import { PageHeader } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { thisMonth } from '../lib/format.ts'

/** The greeting only. The numbers and charts arrive in stage 5. */
export default function Dashboard() {
  const { profile } = useAuth()
  const firstName = profile?.full_name?.trim().split(/\s+/)[0]
  return (
    <PageHeader
      title={firstName ? `Hello, ${firstName}` : 'Hello'}
      subtitle={`This month: ${thisMonth()}`}
    />
  )
}
