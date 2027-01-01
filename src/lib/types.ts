export type Role = 'admin' | 'finance' | 'member' | 'viewer'

export interface Profile {
  id: string
  full_name: string | null
  email: string | null
  role: Role
  active: boolean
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
