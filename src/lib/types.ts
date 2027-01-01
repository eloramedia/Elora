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
