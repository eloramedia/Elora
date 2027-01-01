import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Supabase clears the address once it has read an email link, so a failed link is noted first.
function readLinkError(): boolean {
  const parts = [window.location.hash.slice(1), window.location.search.slice(1)]
  return parts.some((part) => new URLSearchParams(part).has('error_code'))
}

/** True when the page was opened from an email link that has expired or was already used. */
export const emailLinkFailed = readLinkError()

type EmailLinkType = 'invite' | 'recovery'

export interface EmailLink {
  token_hash: string
  type: EmailLinkType
}

/**
 * Our emails carry a one-time code for this app to hand over, and not a link that Supabase uses up as soon as it
 * is opened. Mail services open links to check them, which used up the code before the person got to it.
 */
function readEmailLink(): EmailLink | null {
  const parts = new URLSearchParams(window.location.hash.slice(1))
  const token_hash = parts.get('token_hash')
  const type = parts.get('type')
  return token_hash && (type === 'invite' || type === 'recovery') ? { token_hash, type } : null
}

/** Set when the page was opened from an email link whose code has not been used yet. */
export const emailLink = readEmailLink()

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** The address of the database and its functions. It is not a secret. */
export const supabaseUrl = url ?? ''

export const keysMissing = !url || !key
export const KEYS_MISSING_MESSAGE = 'Supabase keys are missing. Check your settings and restart the app.'

const client = url && key ? createClient(url, key) : null

/** Only call this where `keysMissing` has been ruled out. */
export function supabase(): SupabaseClient {
  if (!client) throw new Error(KEYS_MISSING_MESSAGE)
  return client
}

export const NO_PERMISSION = "You don't have permission to do that."
const LINKED = 'This item is linked to other records, so it cannot be removed.'
const TOO_MANY = 'Too many tries. Wait a few minutes and try again.'
const NO_CONNECTION = 'No connection. Check your internet and try again.'

const messagesByCode: Record<string, string> = {
  '42501': NO_PERMISSION,
  '23001': LINKED,
  '23503': LINKED,
  invalid_credentials: 'Wrong email or password.',
  email_not_confirmed: 'Please confirm your email first (check your inbox).',
  over_request_rate_limit: TOO_MANY,
  over_email_send_rate_limit: TOO_MANY,
  otp_expired: 'This link has expired or was already used.',
  user_banned: 'Your account is not switched on. Ask an Elora admin to help.',
  same_password: 'Choose a password that is different from your old one.',
  weak_password:
    'That password was refused. Use small and capital letters, a number and a symbol such as @ or !, and avoid common passwords.',
}

const INVITES_NOT_READY = 'The invite service is not set up yet. Deploy the manage-team Edge Function in Supabase.'

type TeamAction =
  | { action: 'invite'; email: string; full_name: string; role: string }
  | { action: 'resend' | 'remove' | 'restore'; user_id: string }

/** Asks the manage-team function to do something. Gives back a message if that failed. */
export async function manageTeam(body: TeamAction): Promise<string | null> {
  const { error } = await supabase().functions.invoke('manage-team', { body })
  if (!error) return null
  if (!navigator.onLine) return NO_CONNECTION
  const answer = (error as { context?: unknown }).context
  if (answer instanceof Response) {
    const { error: message } = (await answer.json().catch(() => ({}))) as { error?: string }
    if (message) return /rate limit/i.test(message) ? TOO_MANY : message
  }
  return INVITES_NOT_READY
}

/** Turns any error from Supabase or the browser into one plain sentence. */
export function friendlyError(error: unknown): string {
  const { code, status, name, message } = (error ?? {}) as {
    code?: unknown
    status?: unknown
    name?: unknown
    message?: unknown
  }
  const text = typeof message === 'string' ? message : ''
  if (typeof code === 'string') {
    if (messagesByCode[code]) return messagesByCode[code]
    // P0001 messages are written by our own database rules, in plain words.
    if (code === 'P0001' && text) return text
  }
  if (status === 429) return TOO_MANY
  const unreachable =
    !navigator.onLine ||
    (name === 'AuthRetryableFetchError' && !status) ||
    /failed to fetch|networkerror|load failed/i.test(text)
  if (unreachable) return NO_CONNECTION
  return 'Something went wrong. Please try again.'
}
