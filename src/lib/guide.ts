// The "Get started" steps, in the order that means nothing is missing when a form asks for it.
import type { User } from '@supabase/supabase-js'
import { supabase } from './supabase.ts'
import type { Role } from './types.ts'

export interface Step {
  title: string
  /** Why it comes at this point. */
  why: string
  to: string
  /** Opens the form for a new entry straight away. */
  add?: boolean
  /** Done once one of these lists has something in it. Without lists, it is done once the person has opened it. */
  lists?: string[]
  /** Only the person's own entries count, where they can also see other people's. */
  own?: boolean
}

const reports: Record<Role, string> = {
  admin: '/reports',
  finance: '/create-report',
  viewer: '/create-report',
  member: '/reports',
  follow_up: '/people',
}

const clients: Step = {
  title: 'Add your clients',
  why: 'So you can pick them when you add an event',
  to: '/entries/clients',
  add: true,
  lists: ['clients'],
}
const team: Step = {
  title: 'Invite your team',
  why: 'So you can pick them when you log jobs and pay',
  to: '/admin',
  lists: ['profiles'],
}
const event: Step = {
  title: 'Add an event',
  why: 'Costs, jobs, videos and payments all link to it',
  to: '/entries/events',
  add: true,
  lists: ['events'],
}
const costs: Step = {
  title: 'Add a cost and its receipt',
  why: 'Food, transport and anything else you spend',
  to: '/entries/expenses',
  add: true,
  lists: ['expenses', 'purchases', 'logistics'],
}
const jobs: Step = {
  title: 'Add team jobs and pay',
  why: 'Who did what, and what you owe them',
  to: '/entries/assignments',
  add: true,
  lists: ['assignments'],
}
const payments: Step = {
  title: 'Record a client payment',
  why: 'So you can see who still owes you',
  to: '/entries/client_payments',
  add: true,
  lists: ['client_payments'],
}
const video: Step = {
  title: 'Add a video record',
  why: 'So you can add its views and likes later',
  to: '/entries/records',
  add: true,
  lists: ['records'],
  own: true,
}

const report = (role: Role): Step => ({
  title: 'See your report',
  why: 'Everything you entered, added up for you',
  to: reports[role],
})

export function stepsFor(role: Role): Step[] {
  switch (role) {
    case 'admin':
      return [clients, team, event, costs, jobs, payments, report(role)]
    case 'finance':
      return [clients, event, costs, jobs, payments, report(role)]
    case 'member':
      return [
        costs,
        video,
        { title: 'See your jobs and pay', why: 'What you did, and what is still owed to you', to: '/team' },
        report(role),
      ]
    default:
      return [
        { title: 'Look at the events', why: 'Each one shows its costs, team and videos', to: '/entries/events' },
        { title: 'See the profit per event', why: 'The fee minus every cost', to: '/profit' },
        report(role),
      ]
  }
}

/** True when a list has an entry. The team counts from the second person, because the first is you. */
async function hasEntries(list: string, userId: string, own = false): Promise<boolean> {
  let query = supabase().from(list).select('id').limit(1)
  if (own) query = query.eq('created_by', userId)
  if (list === 'profiles') query = query.neq('id', userId)
  const { data, error } = await query
  if (error) throw error
  return data.length > 0
}

const seenBy = (user: User): string[] => {
  const seen: unknown = user.user_metadata.guide_seen
  return Array.isArray(seen) ? seen.map(String) : []
}

/** Which steps are done, in the same order. */
export function checkSteps(steps: Step[], user: User): Promise<boolean[]> {
  return Promise.all(
    steps.map(async ({ lists, own, to }) => {
      if (!lists) return seenBy(user).includes(to)
      const found = await Promise.all(lists.map((list) => hasEntries(list, user.id, own)))
      return found.includes(true)
    }),
  )
}

/** Kept with the person's login, so the guide looks the same on their phone and computer. */
export const isGuideHidden = (user: User) => user.user_metadata.guide_hidden === true

export async function setGuideHidden(hidden: boolean) {
  await supabase().auth.updateUser({ data: { guide_hidden: hidden } })
}

export async function markSeen(user: User, to: string) {
  if (seenBy(user).includes(to)) return
  await supabase().auth.updateUser({ data: { guide_seen: [...seenBy(user), to] } })
}
