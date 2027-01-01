// Supabase Edge Function: clear-receipts
// Deletes the receipt files of entries that were deleted 30 days ago (sql/012_restore_backup_reminders.sql).
// Only the database calls it. Turn OFF "Verify JWT": the code checks the database's key itself, like send-push.
import { createClient } from 'npm:@supabase/supabase-js@2'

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
    const allowed = await server.rpc('push_key_matches', { key: req.headers.get('x-push-key') ?? '' })
    if (allowed.error) throw allowed.error
    if (!allowed.data) return reply({ error: 'Not allowed.' }, 403)

    const old = await server.from('old_receipts').select('path').limit(500)
    if (old.error) throw old.error
    const paths = old.data.map(({ path }) => path as string)
    if (paths.length === 0) return reply({ cleared: 0 })
    const removed = await server.storage.from('receipts').remove(paths)
    if (removed.error) throw removed.error
    const done = await server.from('old_receipts').delete().in('path', paths)
    if (done.error) throw done.error
    return reply({ cleared: paths.length })
  } catch (problem) {
    console.error('Clearing receipts failed:', (problem as Error).message)
    return reply({ error: 'The receipts could not be cleared.' }, 500)
  }
})
