import { supabase } from './supabase.ts'
import type { Row } from './types.ts'

const PAGE = 1000

/** Loads every row. Supabase gives at most 1,000 at a time. */
export async function loadAll<T = Row>(table: string, columns = '*'): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase()
      .from(table)
      .select(columns)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE) return rows
  }
}

/** Adds in whole kobo, because adding decimals directly drifts. */
export function sumOf(rows: Row[], field: string): number {
  return rows.reduce((total, row) => total + Math.round(Number(row[field] ?? 0) * 100), 0) / 100
}

/** What the active plans cost per month. Yearly plans count as a twelfth. */
export function monthlySubscriptionCost(rows: Row[]): number {
  const active = rows.filter((row) => row.status === 'active')
  return active.reduce((total, row) => total + Number(row.cost) / (row.billing_cycle === 'yearly' ? 12 : 1), 0)
}
