import { Download, Eye, Mail } from 'lucide-react'
import { useEffect, useState } from 'react'
import BackLink from '../components/BackLink.tsx'
import { ReportPaper } from '../components/ReportPaper.tsx'
import Section from '../components/Section.tsx'
import { Button, ErrorBox, IconBadge, Modal, Notice, PageHeader, Stat, Switch } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { useAuth } from '../lib/auth.tsx'
import { useBooks } from '../lib/data.ts'
import { PDF_FAILED, reportFile, saveFile } from '../lib/files.ts'
import { showChoice, showCount, showDate } from '../lib/format.ts'
import { loadAll } from '../lib/load.ts'
import { personName } from '../lib/lookups.tsx'
import { weeklyReport } from '../lib/reportData.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import type { TeamMember } from '../lib/types.ts'

const SOURCES = [
  'expenses',
  'purchases',
  'logistics',
  'assignments',
  'client_payments',
  'subscriptions',
  'event_profit',
] as const

interface Recipients {
  team: TeamMember[]
  chosen: Set<string>
  /** The newest week that went out, and to how many people. */
  last: { date: string; people: number } | null
}

async function loadRecipients(): Promise<Recipients> {
  const [team, chosen, { data: sends, error }] = await Promise.all([
    loadAll<TeamMember>('profiles', 'id, full_name, email, role, active, created_at'),
    loadAll<{ user_id: string }>('report_recipients', 'user_id'),
    supabase().from('weekly_sends').select('week_start, sent_at').order('week_start', { ascending: false }).limit(500),
  ])
  if (error) throw error
  const newest = sends.filter((send) => send.week_start === sends[0].week_start)
  return {
    team: team
      // The follow-up team sees no money.
      .filter((person) => person.active && person.role !== 'follow_up')
      .sort(
        (a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || personName(a).localeCompare(personName(b)),
      ),
    chosen: new Set(chosen.map((row) => row.user_id)),
    last: newest.length > 0 ? { date: newest[0].sent_at, people: newest.length } : null,
  }
}

const people = (count: number) => `${showCount(count)} ${count === 1 ? 'person' : 'people'}`

export default function WeeklyReport() {
  const { user, settings } = useAuth()
  const { data, error, retry } = useBooks(SOURCES)
  const [saved, setSaved] = useState<Recipients | null>(null)
  const [draft, setDraft] = useState<Set<string>>(new Set())
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState<'save' | 'pdf' | null>(null)
  const [viewing, setViewing] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    loadRecipients()
      .then((loaded) => {
        if (!current) return
        setSaved(loaded)
        setDraft(loaded.chosen)
      })
      .catch((problem: unknown) => current && setLoadError(friendlyError(problem)))
    return () => {
      current = false
    }
  }, [attempt])

  const header = (
    <div>
      <BackLink to="/admin" label="Admin" />
      <PageHeader title="Weekly report" subtitle="Choose who gets the company report by email each week" />
    </div>
  )
  if (!data || !saved) {
    return (
      <>
        {header}
        <Waiting
          error={error ?? loadError}
          retry={() => {
            setLoadError(null)
            setAttempt((count) => count + 1)
            retry()
          }}
        />
      </>
    )
  }

  const report = weeklyReport(data, new Date(), { settings, nameOf: data.lookups.nameOf })
  const added = [...draft].filter((id) => !saved.chosen.has(id))
  const removed = [...saved.chosen].filter((id) => !draft.has(id))
  const receivers = saved.team.filter((person) => person.role === 'admin' || draft.has(person.id))

  function toggle(id: string, on: boolean) {
    setMessage(null)
    setDraft((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function save() {
    setBusy('save')
    setMessage(null)
    try {
      const table = () => supabase().from('report_recipients')
      if (added.length > 0) {
        const { error: failed } = await table().upsert(
          added.map((user_id) => ({ user_id, created_by: user!.id })),
          { onConflict: 'user_id', ignoreDuplicates: true },
        )
        if (failed) throw failed
      }
      if (removed.length > 0) {
        const { error: failed } = await table().delete().in('user_id', removed)
        if (failed) throw failed
      }
      const loaded = await loadRecipients()
      setSaved(loaded)
      setDraft(loaded.chosen)
      setMessage({ ok: true, text: 'Saved.' })
    } catch (problem) {
      setMessage({ ok: false, text: friendlyError(problem) })
    }
    setBusy(null)
  }

  async function download() {
    setBusy('pdf')
    setMessage(null)
    try {
      const file = await reportFile(report)
      saveFile(file.name, file)
      setMessage({ ok: true, text: 'PDF downloaded.' })
    } catch {
      setMessage({ ok: false, text: PDF_FAILED })
    }
    setBusy(null)
  }

  return (
    <>
      {header}
      {message && (message.ok ? <Notice>{message.text}</Notice> : <ErrorBox>{message.text}</ErrorBox>)}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
        <Section title="Who receives it" aside={people(receivers.length)}>
          <ul className="divide-y divide-blue-100 dark:divide-blue-900">
            {saved.team.map((person) => {
              const name = personName(person)
              return (
                <li key={person.id} className="flex items-center gap-3 py-3.5">
                  <IconBadge tint="blue" large>
                    {name[0].toUpperCase()}
                  </IconBadge>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold break-words">
                      {name}
                      <span className="font-medium text-muted dark:text-blue-200"> · {showChoice(person.role)}</span>
                    </p>
                    <p className="truncate text-sm text-muted dark:text-blue-200">{person.email}</p>
                  </div>
                  {person.role === 'admin' ? (
                    <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-muted dark:bg-blue-900 dark:text-blue-100">
                      Always sent
                    </span>
                  ) : (
                    <Switch
                      label={`Send to ${name}`}
                      checked={draft.has(person.id)}
                      onChange={(on) => toggle(person.id, on)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          <div className="mt-4 space-y-4">
            <Notice info>Everyone you switch on will see all money amounts in the report, whatever their role.</Notice>
            <Button
              busy={busy === 'save'}
              disabled={busy !== null || added.length + removed.length === 0}
              onClick={() => void save()}
              className="w-full sm:w-auto"
            >
              Save
            </Button>
          </div>
        </Section>
        <div className="space-y-5">
          <div className="flex gap-4 rounded-3xl bg-blue-100 p-5 dark:bg-blue-900/60">
            <IconBadge tint="blue" large>
              <Mail />
            </IconBadge>
            <div className="min-w-0">
              <h2 className="font-extrabold">Every Monday, 8:00 AM</h2>
              <p className="mt-1 text-sm">Covers the week before, Monday to Sunday, with the PDF attached</p>
              <p className="mt-1 text-sm font-semibold">
                {saved.last
                  ? `Last sent ${showDate(saved.last.date)} to ${people(saved.last.people)}`
                  : 'No email sent yet'}
              </p>
            </div>
          </div>
          <Section title="Latest report">
            <p className="font-bold">{report.period}</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <Stat tint="red" title={report.boxes[1].label} value={report.boxes[1].value} />
              <Stat tint="blue" title={report.boxes[0].label} value={report.boxes[0].value} />
            </div>
            <div className="mt-4 grid gap-2.5 sm:grid-cols-[auto_1fr]">
              <Button
                variant="secondary"
                icon={<Eye aria-hidden className="size-5" />}
                onClick={() => setViewing(true)}
                className="px-4! whitespace-nowrap"
              >
                View
              </Button>
              <Button
                variant="soft"
                icon={<Download aria-hidden className="size-5" />}
                busy={busy === 'pdf'}
                disabled={busy !== null}
                onClick={() => void download()}
                className="px-4! whitespace-nowrap"
              >
                Download PDF
              </Button>
            </div>
          </Section>
        </div>
      </div>
      {viewing && (
        <Modal title="Weekly report" onClose={() => setViewing(false)}>
          <ReportPaper report={report} />
        </Modal>
      )}
    </>
  )
}
