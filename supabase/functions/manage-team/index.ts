// Supabase Edge Function: manage-team
// Lets an ACTIVE ADMIN invite people, resend invites, and remove or restore access.
// Turn OFF "Verify JWT" for this function: the code below checks the caller itself.
// The secret key is used only here, on Supabase's server. It must never go into the app.
import { createClient } from 'npm:@supabase/supabase-js@2'

const ROLES = ['admin', 'finance', 'member', 'viewer']

// Supabase adds these automatically. Newer projects have the *_KEYS versions (a JSON list of named keys).
function readKey(newName: string, oldName: string): string {
  const many = Deno.env.get(newName)
  if (many) {
    const key = JSON.parse(many)['default']
    if (key) return key
  }
  const one = Deno.env.get(oldName)
  if (!one) throw new Error(`Missing ${newName}`)
  return one
}

// APP_URLS is a secret you add yourself, comma separated, no slash at the end, e.g.
// https://your-site.netlify.app,http://localhost:5173
const appUrls = () => (Deno.env.get('APP_URLS') ?? '').split(',').map((s) => s.trim()).filter(Boolean)

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin') ?? ''
  const allowed = appUrls().includes(origin)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Vary: 'Origin',
    ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return reply({ error: 'Not allowed.' }, 405)
  if (!allowed) return reply({ error: 'This website is not in APP_URLS for the manage-team function.' }, 403)

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const options = { auth: { persistSession: false, autoRefreshToken: false } }
    const server = createClient(url, readKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), options)

    // 1. The caller must be a signed-in, active admin
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: userData, error: userError } = await server.auth.getUser(token)
    if (userError || !userData.user) return reply({ error: 'Please log in again.' }, 401)
    const callerId = userData.user.id

    // Works as the admin, not as the server, so the access rules apply
    // and the activity log shows who did it
    const asCaller = createClient(url, readKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
      ...options,
      global: { headers: { Authorization: `Bearer ${token}` } },
    })
    const { data: me } = await asCaller.from('profiles').select('role, active').eq('id', callerId).maybeSingle()
    if (!me?.active || me.role !== 'admin') return reply({ error: 'Only admins can manage the team.' }, 403)

    const body = await req.json().catch(() => ({}))
    const redirectTo = `${origin}/set-password`

    // 2. Invite someone new
    if (body.action === 'invite') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const fullName = String(body.full_name ?? '').trim().slice(0, 120)
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return reply({ error: 'Please enter a valid email address.' }, 400)
      if (!ROLES.includes(body.role)) return reply({ error: 'Please choose a role.' }, 400)

      const { data: existing } = await asCaller.from('profiles').select('id').eq('email', email).maybeSingle()
      if (existing) return reply({ error: 'This person is already on the team list. Use the buttons beside their name.' }, 400)

      const { data, error } = await server.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName }, redirectTo })
      if (error) return reply({ error: error.message }, 400)
      const { data: saved, error: saveError } = await asCaller
        .from('profiles').update({ role: body.role, active: true }).eq('id', data.user.id).select('id')
      if (saveError || !saved?.length) {
        return reply({ error: 'The invite was sent but their access was not switched on. Press "Restore access" beside their name.' }, 500)
      }
      return reply({ ok: true, email, role: body.role })
    }

    // 3. Everything else is about someone already on the list
    const userId = String(body.user_id ?? '')
    const { data: person } = await asCaller.from('profiles').select('id, email, active').eq('id', userId).maybeSingle()
    if (!person) return reply({ error: 'Person not found.' }, 404)

    if (body.action === 'resend') {
      if (!person.active) return reply({ error: 'Restore their access first.' }, 400)
      const { data: account, error } = await server.auth.admin.getUserById(userId)
      if (error || !account.user) return reply({ error: 'Person not found.' }, 404)
      // Never opened the invite: send it again. Already opened it: send a password link instead.
      const result = account.user.email_confirmed_at
        ? await server.auth.resetPasswordForEmail(person.email, { redirectTo })
        : await server.auth.admin.inviteUserByEmail(person.email, { redirectTo })
      if (result.error) return reply({ error: result.error.message }, 400)
      return reply({ ok: true, email: person.email })
    }

    if (body.action === 'remove' || body.action === 'restore') {
      if (userId === callerId) return reply({ error: 'You cannot change your own access.' }, 400)
      const restoring = body.action === 'restore'
      // Log-in first, then data access. If either step fails, pressing the same button again is safe.
      const { error: banError } = await server.auth.admin.updateUserById(userId, { ban_duration: restoring ? 'none' : '876000h' })
      if (banError) return reply({ error: 'That did not work. Please try again.' }, 500)
      const { error } = await asCaller.from('profiles').update({ active: restoring }).eq('id', userId)
      if (error) return reply({ error: 'That only half worked. Please press the button again.' }, 500)
      return reply({ ok: true })
    }

    return reply({ error: 'Unknown action.' }, 400)
  } catch (e) {
    console.error(e)
    return reply({ error: 'Something went wrong. Please try again.' }, 500)
  }
})
