import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import Section from '../components/Section.tsx'
import { ErrorBox, IconBadge, Notice, PageHeader, Switch } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { showChoice } from '../lib/format.ts'
import { loadAll } from '../lib/load.ts'
import { personName } from '../lib/lookups.tsx'
import { friendlyError, supabase } from '../lib/supabase.ts'
import type { Profile } from '../lib/types.ts'

/** Where an admin lets team members into People, or shuts them out again. */
export default function PeopleAccess() {
  const [data, setData] = useState<{ team: Profile[]; allowed: Set<string> } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const [team, rows] = await Promise.all([
        loadAll<Profile>('profiles', 'id, full_name, email, role, active'),
        loadAll<{ user_id: string }>('people_access', 'id, user_id'),
      ])
      setData({
        team: team
          .filter((person) => person.active)
          .sort(
            (a, b) =>
              Number(b.role === 'admin') - Number(a.role === 'admin') || personName(a).localeCompare(personName(b)),
          ),
        allowed: new Set(rows.map((row) => row.user_id)),
      })
    } catch (problem) {
      setLoadError(friendlyError(problem))
    }
  }, [])
  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  async function change(person: Profile, on: boolean) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const table = supabase().from('people_access')
    const { error } = on ? await table.insert({ user_id: person.id }) : await table.delete().eq('user_id', person.id)
    await load()
    setBusy(false)
    setMessage(
      error
        ? { ok: false, text: friendlyError(error) }
        : { ok: true, text: `${personName(person)} ${on ? 'can open People now.' : 'can no longer open People.'}` },
    )
  }

  const header = (
    <div>
      <BackLink to="/people" label="People" />
      <PageHeader title="Who can open People" subtitle="Give access, or take it away at any time" />
    </div>
  )
  if (!data) {
    return (
      <>
        {header}
        <Waiting error={loadError} retry={() => void load()} />
      </>
    )
  }
  return (
    <>
      {header}
      {message && (message.ok ? <Notice>{message.text}</Notice> : <ErrorBox>{message.text}</ErrorBox>)}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
        <Section title="Your team">
          <ul className="divide-y divide-blue-100 dark:divide-blue-900">
            {data.team.map((person) => {
              const name = personName(person)
              return (
                <li key={person.id} className="flex items-center gap-3 py-3.5">
                  <IconBadge tint="blue" large>
                    {name[0].toUpperCase()}
                  </IconBadge>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium break-words">{name}</p>
                    <p className="text-sm text-muted dark:text-blue-200">{showChoice(person.role)}</p>
                  </div>
                  {person.role === 'admin' ? (
                    <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-muted dark:bg-blue-900 dark:text-blue-100">
                      Always
                    </span>
                  ) : (
                    <Switch
                      label={`Let ${name} open People`}
                      checked={data.allowed.has(person.id)}
                      onChange={(on) => void change(person, on)}
                    />
                  )}
                </li>
              )
            })}
          </ul>
        </Section>
        <Section title="What they can do">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>See, add, import and edit everyone's details and notes</li>
            <li>Open WhatsApp, a call or an email, and note the contact</li>
            <li>They cannot delete a person. Only admins can</li>
          </ul>
          <p className="mt-4 text-sm text-muted dark:text-blue-200">
            For someone who should see only People and no money, choose the role Follow-up team when you{' '}
            <Link to="/admin" className="font-medium text-blue-700 underline underline-offset-4 dark:text-blue-300">
              invite them
            </Link>
            . They get access by themselves.
          </p>
        </Section>
      </div>
    </>
  )
}
