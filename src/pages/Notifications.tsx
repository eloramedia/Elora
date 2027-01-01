import { format, isToday, isYesterday, parseISO } from 'date-fns'
import { Bell, CheckCheck } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import BackLink from '../components/BackLink.tsx'
import Section from '../components/Section.tsx'
import { Button, Empty, ErrorBox, IconBadge, Loading, Notice, PageHeader, Switch } from '../components/ui.tsx'
import { useAlerts } from '../lib/alerts.tsx'
import { useAuth } from '../lib/auth.tsx'
import { readPush, turnOffPush, turnOnPush, type PushState } from '../lib/push.ts'
import { homeOf } from '../lib/menu.ts'
import { isSoundOn, ring, setSound } from '../lib/ring.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import type { Role } from '../lib/types.ts'

const forManagers = [
  'A new job, and who on the team did it',
  'A payment from a client',
  'A subscription that renews in 3 days',
  'An event that has ended while the client still owes you, once a week until it is paid',
  'Your own jobs, and when you are paid',
]
const toldAbout: Record<Role, string[]> = {
  admin: forManagers,
  finance: forManagers,
  member: ['A new job for you', 'When you are paid for a job'],
  viewer: ['A job given to you'],
  follow_up: [],
}

function when(date: string): string {
  const day = parseISO(date)
  const time = format(day, 'h:mm a')
  if (isToday(day)) return `Today, ${time}`
  return isYesterday(day) ? `Yesterday, ${time}` : format(day, 'd MMM yyyy, h:mm a')
}

const isApple = () =>
  /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)

const pushHelp: Record<PushState, ReactNode> = {
  on: 'You get alerts here even when the app is closed.',
  off: 'Turn this on to get alerts when the app is closed.',
  blocked: 'Your browser is blocking alerts. Open its site settings for this page, allow notifications, then refresh.',
  unsupported: null,
}

function Setting({ label, help, children }: { label: string; help: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        <p className="mt-0.5 text-sm text-muted dark:text-blue-200">{help}</p>
      </div>
      {children}
    </div>
  )
}

function Settings({ role, seesPeople }: { role: Role; seesPeople: boolean }) {
  const { check } = useAlerts()
  const [push, setPush] = useState<PushState | null>(null)
  const [sound, setSoundShown] = useState(isSoundOn)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let current = true
    readPush()
      .then((state) => current && setPush(state))
      .catch(() => current && setPush('off'))
    return () => {
      current = false
    }
  }, [])

  async function switchPush(on: boolean) {
    setBusy(true)
    setResult(null)
    const problem = on ? await turnOnPush() : await turnOffPush().then(() => null, friendlyError)
    setPush(await readPush().catch(() => 'off' as const))
    setBusy(false)
    if (problem) setResult({ ok: false, text: problem })
  }

  async function test() {
    setBusy(true)
    setResult(null)
    const { error } = await supabase().rpc('send_test_notification')
    if (!error) await check()
    setBusy(false)
    setResult(error ? { ok: false, text: friendlyError(error) } : { ok: true, text: 'Test alert sent.' })
  }

  return (
    <Section title="Alert settings">
      <div className="divide-y divide-blue-100 dark:divide-blue-900">
        <Setting
          label="Alerts on this device"
          help={
            push === null ? (
              'Checking…'
            ) : push === 'unsupported' ? (
              <>
                {isApple()
                  ? 'On an iPhone or iPad, install the app first, open it from your home screen, then turn this on. '
                  : 'This browser cannot show alerts when the app is closed. Try Chrome or Edge, or install the app. '}
                <Link
                  to="/install"
                  className="inline-flex min-h-11 items-center font-medium text-blue-700 underline underline-offset-4 dark:text-blue-300"
                >
                  How to install
                </Link>
              </>
            ) : (
              pushHelp[push]
            )
          }
        >
          {(push === 'on' || push === 'off') && (
            <Switch
              label="Alerts on this device"
              checked={push === 'on'}
              onChange={(on) => {
                if (!busy) void switchPush(on)
              }}
            />
          )}
        </Setting>
        <Setting
          label="Ring while the app is open"
          help="When the app is closed, your phone or computer plays its own alert sound."
        >
          <Switch
            label="Ring while the app is open"
            checked={sound}
            onChange={(on) => {
              setSound(on)
              setSoundShown(on)
              if (on) ring()
            }}
          />
        </Setting>
        <div className="space-y-4 py-4">
          <Button variant="soft" busy={busy} icon={<Bell aria-hidden className="size-5" />} onClick={() => void test()}>
            Send me a test
          </Button>
          {result && (result.ok ? <Notice>{result.text}</Notice> : <ErrorBox>{result.text}</ErrorBox>)}
        </div>
        <div className="pt-4">
          <p className="font-medium">What you are told about</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted dark:text-blue-200">
            {[
              ...toldAbout[role],
              ...(seesPeople ? ['People to contact, on the day you chose. No names are shown.'] : []),
            ].map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted dark:text-blue-200">You are not told about things you did yourself.</p>
        </div>
      </div>
    </Section>
  )
}

export default function Notifications() {
  const { profile } = useAuth()
  const { alerts, unread, error, markRead } = useAlerts()
  const navigate = useNavigate()
  const [leaving, setLeaving] = useState(false)
  if (!profile) return null
  const home = homeOf(profile)
  return (
    // Slides in from the right edge, and back out again with the arrow.
    <div
      className={`space-y-6 **:[.animate-rise]:animate-none ${leaving ? 'animate-slide-out' : 'animate-slide-in'}`}
      onAnimationEnd={({ target, currentTarget }) => {
        if (leaving && target === currentTarget) navigate(home)
      }}
    >
      <div>
        <BackLink
          to={home}
          label={home === '/' ? 'Dashboard' : 'Back'}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey) return
            event.preventDefault()
            setLeaving(true)
          }}
        />
        <PageHeader
          title="Notifications"
          subtitle={unread > 0 ? `${unread} not read yet` : 'You are up to date'}
          actions={
            unread > 0 && (
              <Button
                variant="secondary"
                icon={<CheckCheck aria-hidden className="size-5" />}
                onClick={() => void markRead()}
              >
                Mark all as read
              </Button>
            )
          }
        />
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section title="Latest">
          {!alerts ? (
            !error && <Loading />
          ) : alerts.length === 0 ? (
            <Empty>No alerts yet. New ones show up here.</Empty>
          ) : (
            <ul className="divide-y divide-blue-100 dark:divide-blue-900">
              {alerts.map((alert) => (
                <li key={alert.id}>
                  <Link
                    to={alert.link ?? '/notifications'}
                    onClick={() => void markRead([alert.id])}
                    className="-mx-2 flex items-center gap-3 rounded-2xl px-2 py-3.5 transition-colors hover:bg-blue-50 dark:hover:bg-blue-950"
                  >
                    <IconBadge tint={alert.read_at ? 'blue' : 'red'} large>
                      <Bell />
                    </IconBadge>
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words ${alert.read_at ? 'font-normal' : 'font-medium'}`}>
                        {alert.title}
                        {!alert.read_at && <span className="sr-only"> (not read yet)</span>}
                      </span>
                      <span className="block text-sm break-words text-muted dark:text-blue-200">{alert.body}</span>
                      <span className="block text-xs text-muted dark:text-blue-200">{when(alert.created_at)}</span>
                    </span>
                    {!alert.read_at && <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-brand-600" />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Settings role={profile.role} seesPeople={profile.sees_people === true} />
      </div>
    </div>
  )
}
