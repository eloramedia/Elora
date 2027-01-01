import { Download, Lock } from 'lucide-react'
import { useState } from 'react'
import BackLink from '../components/BackLink.tsx'
import Message from '../components/Message.tsx'
import Section from '../components/Section.tsx'
import { Button, ErrorBox, Notice, PageHeader } from '../components/ui.tsx'
import { useAuth } from '../lib/auth.tsx'
import { showCount } from '../lib/format.ts'
import { friendlyError } from '../lib/supabase.ts'

export default function Backup() {
  const { profile } = useAuth()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  if (!profile?.super_admin) {
    return (
      <Message icon={Lock} title="Only a super admin can open this page." text="Use the menu to go somewhere else." />
    )
  }

  async function download() {
    setBusy(true)
    setResult(null)
    try {
      // The Excel tools load only when someone asks for a backup.
      const { saveBackup } = await import('../lib/backup.ts')
      const count = await saveBackup()
      setResult({ ok: true, text: `Downloaded ${showCount(count)} records. Look in your Downloads folder.` })
    } catch (problem) {
      setResult({ ok: false, text: friendlyError(problem) })
    }
    setBusy(false)
  }

  return (
    <>
      <div>
        <BackLink to="/admin" label="Admin" />
        <PageHeader title="Full backup" subtitle="All your records in one Excel file" />
      </div>
      {result && (result.ok ? <Notice>{result.text}</Notice> : <ErrorBox>{result.text}</ErrorBox>)}
      <Section title="What is in it" className="lg:max-w-2xl">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Every list in Entries, such as events, expenses and client payments</li>
          <li>Clients, People and their contact history</li>
          <li>Your team, with their roles</li>
        </ul>
        <p className="mt-4 text-sm text-muted dark:text-blue-200">
          Each kind has its own sheet. Receipt photos, passwords, the activity log and Recently deleted are not in it.
        </p>
        <p className="mt-3 text-sm text-muted dark:text-blue-200">
          The file shows phone numbers, private notes and pay, so keep it where only you can open it. The activity log
          notes who downloads a backup.
        </p>
        <Button
          busy={busy}
          icon={<Download aria-hidden className="size-4.5" />}
          onClick={() => void download()}
          className="mt-5"
        >
          Download backup
        </Button>
      </Section>
    </>
  )
}
