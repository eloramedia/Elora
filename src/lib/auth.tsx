import type { User } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { turnOffPush } from './push.ts'
import { friendlyError, keysMissing, NO_PERMISSION, supabase } from './supabase.ts'
import type { Profile, Settings } from './types.ts'

const REFRESH_AFTER = 5 * 60 * 1000

interface Loaded {
  userId: string
  profile: Profile | null
  settings: Settings | null
}

export interface Auth {
  /** True until we know who is signed in and, if someone is, what they may see. */
  loading: boolean
  user: User | null
  /** Empty when the person is signed in but has no profile. */
  profile: Profile | null
  settings: Settings | null
  /** An invited person who has not chosen a password yet. */
  needsPassword: boolean
  /** Set when the profile could not be loaded at all. */
  error: string | null
  retry: () => void
  /** Saves the person's own name. Gives back a message if it failed. */
  saveName: (name: string) => Promise<string | null>
  /** Loads the profile and the currency again, after a change. */
  reload: () => Promise<void>
  /** Gives back a message if logging out failed. */
  logOut: () => Promise<string | null>
}

const AuthContext = createContext<Auth | null>(null)

async function load(userId: string): Promise<Loaded> {
  const [profile, settings, people, superAdmin] = await Promise.all([
    supabase().from('profiles').select('id, full_name, email, role, active').eq('id', userId).maybeSingle<Profile>(),
    supabase().from('settings').select('currency_code, currency_symbol, locale').maybeSingle<Settings>(),
    // If one of these fails, that right stays hidden and the rest of the app still opens.
    supabase().rpc('sees_people'),
    supabase().rpc('is_super_admin'),
  ])
  const error = profile.error ?? settings.error
  if (error) throw error
  return {
    userId,
    profile: profile.data && {
      ...profile.data,
      sees_people: people.data === true,
      super_admin: superAdmin.data === true,
    },
    settings: settings.data,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [started, setStarted] = useState(keysMissing)
  const [user, setUser] = useState<User | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastLoad = useRef(0)
  const wantedUser = useRef<string | null>(null)
  const userId = user?.id ?? null

  useEffect(() => {
    if (keysMissing) return
    const { data } = supabase().auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (!session) {
        // Nothing from the last person stays behind.
        setLoaded(null)
        setError(null)
      }
      setStarted(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const refresh = useCallback(async (id: string) => {
    lastLoad.current = Date.now()
    try {
      const next = await load(id)
      // Someone else may have signed in while this was loading.
      if (wantedUser.current !== id) return
      setLoaded(next)
      setError(null)
    } catch (problem) {
      if (wantedUser.current === id) setError(friendlyError(problem))
    }
  }, [])

  useEffect(() => {
    wantedUser.current = userId
    if (!userId) return
    void refresh(userId)

    // A changed role shows up when the app comes back into view, without logging out.
    function onVisible() {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > REFRESH_AFTER) {
        void refresh(userId!)
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId, refresh])

  const current = loaded && loaded.userId === userId ? loaded : null

  const auth: Auth = {
    loading: !started || (userId !== null && !current && !error),
    user,
    profile: current?.profile ?? null,
    settings: current?.settings ?? null,
    needsPassword: Boolean(user?.invited_at) && user?.user_metadata.password_set !== true,
    // A failed refresh in the background keeps the last known profile.
    error: current ? null : error,
    retry: () => {
      setError(null)
      if (userId) void refresh(userId)
    },
    saveName: async (name) => {
      const full_name = name.trim()
      if (!full_name) return 'Enter your name.'
      if (!userId) return NO_PERMISSION
      const { data, error: problem } = await supabase()
        .from('profiles')
        .update({ full_name })
        .eq('id', userId)
        .select('id')
      if (problem) return friendlyError(problem)
      // The access rules hide rows a person may not change, so no row back means no permission.
      if (data.length === 0) return NO_PERMISSION
      await refresh(userId)
      return null
    },
    reload: async () => {
      if (userId) await refresh(userId)
    },
    logOut: async () => {
      // Logging out matters more, so a failure here does not stop it.
      await turnOffPush().catch(() => undefined)
      const { error: problem } = await supabase().auth.signOut()
      return problem ? friendlyError(problem) : null
    },
  }

  return <AuthContext value={auth}>{children}</AuthContext>
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth needs an AuthProvider above it')
  return auth
}
