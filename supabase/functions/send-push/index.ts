// Supabase Edge Function: send-push
// Sends alerts that have not gone out yet to the phones and computers of the people they are for.
// Only the database calls it (sql/007_push.sql). Turn OFF "Verify JWT": the code checks the database's key itself.
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

interface Alert {
  id: string
  user_id: string
  title: string
  body: string
  link: string | null
  roles: string[] | null
}
interface Device {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

// Push services want to know which site is sending.
const SITE = 'https://elorafintrack.netlify.app'
const HOUR = 60 * 60 * 1000

const reply = (body: unknown, status = 200) => Response.json(body, { status })

function setting(name: string): string {
  const value = Deno.env.get(name)
  if (!value) throw new Error(`The secret ${name} is missing`)
  return value
}

// Newer projects have the *_KEYS version, a JSON list of named keys.
function serverKey(): string {
  const many = Deno.env.get('SUPABASE_SECRET_KEYS')
  return (many && JSON.parse(many)['default']) || setting('SUPABASE_SERVICE_ROLE_KEY')
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'Not allowed.' }, 405)
  try {
    const server = createClient(setting('SUPABASE_URL'), serverKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const ask = async (name: string, args = {}) => {
      const { data, error } = await server.rpc(name, args)
      if (error) throw error
      return data
    }
    if (!(await ask('push_key_matches', { key: req.headers.get('x-push-key') ?? '' }))) {
      return reply({ error: 'Not allowed.' }, 403)
    }

    let [keys] = await ask('read_push_keys')
    if (!keys) {
      const made = webpush.generateVAPIDKeys()
      await ask('store_push_keys', { public_key: made.publicKey, private_key: made.privateKey })
      keys = (await ask('read_push_keys'))[0]
    }

    // Marked first, so two calls at the same moment cannot send the same alert twice.
    const { data: alerts, error } = await server
      .from('notifications')
      .update({ pushed_at: new Date().toISOString() })
      .is('pushed_at', null)
      .gte('created_at', new Date(Date.now() - HOUR).toISOString())
      .select('id, user_id, title, body, link, roles')
      .returns<Alert[]>()
    if (error) throw error
    if (alerts.length === 0) return reply({ sent: 0, failed: 0 })

    const userIds = [...new Set(alerts.map((alert) => alert.user_id))]
    const [people, devices] = await Promise.all([
      server.from('profiles').select('id, role').eq('active', true).in('id', userIds),
      server
        .from('push_devices')
        .select('id, user_id, endpoint, p256dh, auth')
        .in('user_id', userIds)
        .returns<Device[]>(),
    ])
    if (people.error) throw people.error
    if (devices.error) throw devices.error
    const roleOf = new Map(people.data.map((person) => [person.id, person.role]))

    const gone = new Set<string>()
    let sent = 0
    let failed = 0
    const send = async (alert: Alert, device: Device) => {
      try {
        const { id, title, body, link } = alert
        const {
          endpoint,
          method,
          headers,
          body: content,
        } = webpush.generateRequestDetails(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          JSON.stringify({ id, title, body, link }),
          {
            vapidDetails: { subject: SITE, publicKey: keys.public_key, privateKey: keys.private_key },
            TTL: 24 * 60 * 60,
            urgency: 'high',
          },
        )
        const answer = await fetch(endpoint, { method, headers, body: content, signal: AbortSignal.timeout(10_000) })
        await answer.body?.cancel()
        if (answer.ok) sent += 1
        else {
          failed += 1
          // The person turned alerts off or removed the app there.
          if (answer.status === 404 || answer.status === 410) gone.add(device.id)
          else console.error(`${new URL(endpoint).host} answered ${answer.status}`)
        }
      } catch (problem) {
        failed += 1
        console.error('An alert could not be sent:', (problem as Error).message)
      }
    }
    await Promise.all(
      alerts.flatMap((alert) => {
        const role = roleOf.get(alert.user_id)
        if (!role || (alert.roles && !alert.roles.includes(role))) return []
        return devices.data.filter((device) => device.user_id === alert.user_id).map((device) => send(alert, device))
      }),
    )
    if (gone.size > 0)
      await server
        .from('push_devices')
        .delete()
        .in('id', [...gone])
    return reply({ sent, failed })
  } catch (problem) {
    console.error('Alerts failed:', (problem as Error).message)
    return reply({ error: 'The alerts could not be sent.' }, 500)
  }
})
