/** The owner chose 6 in place of the 10 in the spec. Supabase enforces the same number. */
export const SHORTEST_PASSWORD = 6

export type Role = 'admin' | 'finance' | 'member' | 'viewer'

export interface Profile {
  id: string
  full_name: string | null
  email: string | null
  role: Role
  active: boolean
}

/** A profile as the Admin page lists it. */
export interface TeamMember extends Profile {
  created_at: string
}

export interface Settings {
  currency_code: string
  currency_symbol: string
  locale: string
}

/** One row of any entries list. Each list describes its own fields in tables.ts. */
export interface Row {
  id: string
  created_by: string | null
  created_at: string
  [field: string]: string | number | null
}
