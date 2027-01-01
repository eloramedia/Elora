import { format, parseISO } from 'date-fns'
import { Copy, ExternalLink, RefreshCw, Table2, Unplug } from 'lucide-react'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import BackLink from '../components/BackLink.tsx'
import Section from '../components/Section.tsx'
import { Button, ConfirmDialog, ErrorBox, Field, Input, Notice, PageHeader } from '../components/ui.tsx'
import Waiting from '../components/Waiting.tsx'
import { friendlyError, supabase, supabaseUrl } from '../lib/supabase.ts'

interface SheetLink {
  token: string
  last_read_at: string | null
}

const MORE_TABS = [
  { part: 'events', name: 'Events', about: 'Fee, received, owed, costs and profit' },
  { part: 'payments', name: 'Client payments', about: 'Every payment from a client' },
  { part: 'spending', name: 'Spending', about: 'Expenses, purchases, logistics and team pay' },
  { part: 'jobs', name: 'Team jobs', about: 'Who did what, and their pay' },
  { part: 'videos', name: 'Videos', about: 'Status, delivery dates and views' },
]

function Step({ number, title, children }: { number: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 font-extrabold dark:bg-blue-900"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-3 pt-1.5">
        <p className="font-bold">{title}</p>
        {children}
      </div>
    </li>
  )
}

/** Where an admin connects their own Google Sheet, which then fills itself from the app. */
export default function GoogleSheet() {
  // Empty while loading, null when no sheet is connected.
  const [link, setLink] = useState<SheetLink | null>()
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<'new' | 'off' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    const { data, error } = await supabase().from('sheet_link').select('token, last_read_at').maybeSingle<SheetLink>()
    if (error) setLoadError(friendlyError(error))
    else setLink(data)
  }, [])

  useEffect(() => {
    const first = setTimeout(() => void load(), 0)
    // Coming back from the sheet shows at once whether it worked.
    const look = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', look)
    return () => {
      clearTimeout(first)
      document.removeEventListener('visibilitychange', look)
    }
  }, [load])

  async function change(action: 'connect_sheet' | 'disconnect_sheet', done: string) {
    setBusy(true)
    setMessage(null)
    const { error } = await supabase().rpc(action)
    if (!error) await load()
    setBusy(false)
    setAsking(null)
    setMessage(error ? { ok: false, text: friendlyError(error) } : { ok: true, text: done })
  }

  const formula = (part: string) =>
    `=IMPORTDATA("${supabaseUrl}/functions/v1/sheet-record?part=${part}&key=${link?.token ?? ''}")`

  async function copy(part: string, name: string) {
    try {
      await navigator.clipboard.writeText(formula(part))
      setMessage({ ok: true, text: `${name} formula copied. Paste it in cell A1 of an empty tab.` })
    } catch {
      setMessage({ ok: false, text: 'The formula could not be copied. Click it, then press Ctrl and C.' })
    }
  }

  const header = (
    <div>
      <BackLink to="/admin" label="Admin" />
      <PageHeader title="Google Sheet" subtitle="Keep a record of everything in your own sheet" />
    </div>
  )
  if (link === undefined) {
    return (
      <>
        {header}
        <Waiting error={loadError} retry={() => void load()} />
      </>
    )
  }

  const status = message && (message.ok ? <Notice>{message.text}</Notice> : <ErrorBox>{message.text}</ErrorBox>)
  if (!link) {
    return (
      <>
        {header}
        {status}
        <Section title="Not connected yet">
          <div className="space-y-5">
            <p>
              Your sheet fills itself from the app: events, client payments, spending, team jobs, videos and
              subscriptions. It goes one way, so nothing in the sheet can change the app.
            </p>
            <p>You don't give the app your Google password or any access to your Google account.</p>
            <Button
              busy={busy}
              icon={<Table2 aria-hidden className="size-5" />}
              onClick={() => void change('connect_sheet', 'Ready. Now follow the steps below.')}
            >
              Start connecting
            </Button>
          </div>
        </Section>
      </>
    )
  }

  return (
    <>
      {header}
      {status}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
        <Section title="Connect your sheet">
          <ol className="space-y-6">
            <Step number={1} title="On a computer, open your sheet and pick an empty tab">
              <a
                href="https://sheets.google.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 font-bold ring-1 ring-blue-200 ring-inset transition-colors hover:text-brand-700 dark:ring-blue-800 dark:hover:text-brand-300"
              >
                <ExternalLink aria-hidden className="size-5" />
                Open Google Sheets
              </a>
            </Step>
            <Step number={2} title="Copy this formula">
              <Field label="Formula for everything">
                <Input readOnly value={formula('everything')} onFocus={(event) => event.target.select()} />
              </Field>
              <Button
                icon={<Copy aria-hidden className="size-5" />}
                onClick={() => void copy('everything', 'Everything')}
              >
                Copy formula
              </Button>
            </Step>
            <Step number={3} title="Click cell A1, paste, and press Enter">
              <p className="text-sm text-muted dark:text-blue-200">A1 is the first box, at the top left.</p>
            </Step>
            <Step number={4} title="Press Allow access when Google asks">
              <p className="text-sm text-muted dark:text-blue-200">
                The bar appears at the top of the sheet. Your records fill the tab a few seconds later.
              </p>
            </Step>
          </ol>
        </Section>
        <div className="space-y-5">
          <Section title="Is it working?">
            {link.last_read_at ? (
              <Notice>
                Your sheet last collected its records on {format(parseISO(link.last_read_at), "d MMM yyyy 'at' h:mm a")}
                .
              </Notice>
            ) : (
              <p>Your sheet has not collected anything yet. Finish the steps, then come back here.</p>
            )}
            <ul className="mt-4 list-disc space-y-1.5 pl-5 text-sm text-muted dark:text-blue-200">
              <li>Google collects new records about every hour while the sheet is open.</li>
              <li>Don't type in a tab the app fills. Write your own notes in another tab.</li>
              <li>Something deleted in the app also leaves the sheet.</li>
              <li>Anyone you share the sheet with sees all amounts and can copy the formula, so keep it to admins.</li>
            </ul>
          </Section>
          <Section title="Separate tabs, if you want them">
            <p className="text-sm text-muted dark:text-blue-200">
              Add a tab with the + at the bottom of the sheet, then paste one of these in its cell A1.
            </p>
            <ul className="mt-2 divide-y divide-blue-100 dark:divide-blue-900">
              {MORE_TABS.map(({ part, name, about }) => (
                <li key={part} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{name}</p>
                    <p className="text-sm text-muted dark:text-blue-200">{about}</p>
                  </div>
                  <Button variant="soft" aria-label={`Copy ${name} formula`} onClick={() => void copy(part, name)}>
                    Copy
                  </Button>
                </li>
              ))}
            </ul>
          </Section>
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="secondary"
              icon={<RefreshCw aria-hidden className="size-5" />}
              onClick={() => setAsking('new')}
            >
              Make a new key
            </Button>
            <Button
              variant="secondary"
              icon={<Unplug aria-hidden className="size-5" />}
              onClick={() => setAsking('off')}
            >
              Disconnect
            </Button>
          </div>
        </div>
      </div>
      {asking && (
        <ConfirmDialog
          title={asking === 'new' ? 'Make a new key?' : 'Disconnect the sheet?'}
          message={
            asking === 'new'
              ? 'The formulas in your sheet stop working. Copy each one again from here and paste it over the old one.'
              : 'Your sheet stops collecting records, and its rows disappear the next time it looks. To keep them, make a copy first: in the sheet, select all, copy, then paste values only.'
          }
          action={asking === 'new' ? 'Make a new key' : 'Disconnect'}
          busy={busy}
          onConfirm={() =>
            void (asking === 'new'
              ? change('connect_sheet', 'New key ready. Copy the formula again and paste it in your sheet.')
              : change('disconnect_sheet', 'The sheet is disconnected.'))
          }
          onCancel={() => setAsking(null)}
        />
      )}
    </>
  )
}
