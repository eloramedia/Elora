import { supabase } from './supabase.ts'
import type { Row } from './types.ts'

const PAGE = 1000

/** Loads every row. Supabase gives at most 1,000 at a time. */
export async function loadAll<T = Row>(table: string, columns = '*', order = ['id']): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    let query = supabase().from(table).select(columns)
    for (const column of order) query = query.order(column)
    const { data, error } = await query.range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...(data as T[]))
    if (data.length < PAGE) return rows
  }
}
