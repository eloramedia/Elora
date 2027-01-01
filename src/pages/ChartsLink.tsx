import { Copy, ExternalLink, Link2, Link2Off, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import BackLink from '../components/BackLink.tsx'
import Section from '../components/Section.tsx'
import { Button, ConfirmDialog, ErrorBox, Field, Input, Notice, PageHeader, Switch } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { friendlyError, supabase } from '../lib/supabase.ts'

interface Shared {
  token: string
  show_amounts: boolean
}

type Step = 'make' | 'amounts' | 'new' | 'off'

const SEES = [
  'Events and videos delivered each month',
  'Income and spending compared, month by month',
  'Where the money goes, by category',
  'Paid and voluntary work, and views on each platform',
]

/** Where an admin makes the view-only link to the charts, changes it or switches it off. */
export default function ChartsLink() {
  // Empty while loading, null when there is no link.
  const [shared, setShared] = useState<Shared | null>()
  const [loadError, setLoadError] = useState<string | null>(null)
  const [amounts, setAmounts] = useState(false)
  const [busy, setBusy] = useState<Step | null>(null)
  const [asking, setAsking] = useState<'new' | 'off' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    const { data, error } = await supabase().from('shared_charts').select('token, show_amounts').maybeSingle<Shared>()
    if (error) return setLoadError(friendlyError(error))
    setShared(data)
    setAmounts(data?.show_amounts ?? false)
  }, [])

  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    return () => clearTimeout(first)
  }, [load])

  async function change(step: Step, withAmounts: boolean, done: string) {
    setBusy(step)
    setMessage(null)
    const { error } =
      step === 'off'
        ? await supabase().rpc('stop_sharing_charts')
        : await supabase().rpc('share_charts', { with_amounts: withAmounts, new_link: step === 'new' })
    if (!error) await load()
    setBusy(null)
    setAsking(null)
    setMessage(error ? { ok: false, text: friendlyError(error) } : { ok: true, text: done })
  }

  const address = shared ? `${window.location.origin}/charts#${shared.token}` : ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setMessage({ ok: true, text: 'Link copied. Paste it in a message or an email.' })
    } catch {
      setMessage({ ok: false, text: 'The link could not be copied. Press and hold it, then choose Copy.' })
    }
  }

  const header = (
    <div>
      <BackLink to="/admin" label="Admin" />
      <PageHeader title="Charts link" subtitle="Let people see your charts without a login" />
    </div>
  )
  if (shared === undefined) {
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
        <Section title={shared ? 'Your link is on' : 'No link yet'}>
          <div className="space-y-5">
            {shared && (
              <>
                <Field label="Link to share">
                  <Input readOnly value={address} onFocus={(event) => event.target.select()} />
                </Field>
                <div className="flex flex-wrap gap-2.5">
                  <Button icon={<Copy aria-hidden className="size-5" />} onClick={() => void copy()}>
                    Copy link
                  </Button>
                  <a
                    href={address}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
                  >
                    <ExternalLink aria-hidden className="size-5" />
                    See what they see
                  </a>
                </div>
              </>
            )}
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-bold">Show money amounts</p>
                <p className="text-sm text-muted dark:text-blue-200">
                  {amounts
                    ? 'Everyone with the link sees your real income and spending.'
                    : 'People see percentages only, never an amount.'}
                </p>
              </div>
              <Switch
                label="Show money amounts"
                checked={amounts}
                onChange={(on) => {
                  if (busy) return
                  if (!shared) setAmounts(on)
                  else void change('amounts', on, on ? 'Amounts are shown now.' : 'Amounts are hidden now.')
                }}
              />
            </div>
            {shared ? (
              <div className="flex flex-wrap gap-2.5 border-t border-blue-100 pt-5 dark:border-blue-900">
                <Button
                  variant="secondary"
                  icon={<RefreshCw aria-hidden className="size-5" />}
                  onClick={() => setAsking('new')}
                >
                  Make a new link
                </Button>
                <Button
                  variant="secondary"
                  icon={<Link2Off aria-hidden className="size-5" />}
                  onClick={() => setAsking('off')}
                >
                  Switch off
                </Button>
              </div>
            ) : (
              <Button
                busy={busy === 'make'}
                icon={<Link2 aria-hidden className="size-5" />}
                onClick={() => void change('make', amounts, 'Your link is ready. Press Copy link, then send it.')}
              >
                Make the link
              </Button>
            )}
          </div>
        </Section>
        <Section title="What people see">
          <ul className="list-disc space-y-1.5 pl-5">
            {SEES.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted dark:text-blue-200">
            Always the last six months. They never see names of clients, events, videos or your team, and they cannot
            change anything. Anyone who gets the link can open it.
          </p>
        </Section>
      </div>
      {asking && (
        <ConfirmDialog
          title={asking === 'new' ? 'Make a new link?' : 'Switch off the link?'}
          message={
            asking === 'new'
              ? 'The old link stops working straight away. Send the new one to the people who should still see the charts.'
              : 'People who have the link can no longer see the charts. You can make a new link at any time.'
          }
          action={asking === 'new' ? 'Make a new link' : 'Switch off'}
          busy={busy !== null}
          onConfirm={() =>
            void change(
              asking,
              amounts,
              asking === 'new' ? 'Your new link is ready. The old one no longer works.' : 'The link is switched off.',
            )
          }
          onCancel={() => setAsking(null)}
        />
      )}
    </>
  )
}
