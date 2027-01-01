export type Role = 'admin' | 'finance' | 'member' | 'viewer' | 'follow_up'

export interface Profile {
  id: string
  full_name: string | null
  email: string | null
  role: Role
  active: boolean
  /** May open People. Only filled in for the person who is signed in. */
  sees_people?: boolean
  /** May change roles. Only filled in for the person who is signed in. */
  super_admin?: boolean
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
