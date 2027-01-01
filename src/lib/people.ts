// The people the team follows up. Only those an admin lets in can load any of this.
import { loadAll } from './load.ts'
import { supabase } from './supabase.ts'

export interface PersonDetails {
  full_name: string
  phone: string | null
  whatsapp: string | null
  email: string | null
  country: string | null
  city: string | null
  found_through: string | null
  event_ids: string[]
  books: string[]
  feelings: string[]
  notes: string | null
}

export interface ContactPerson extends PersonDetails {
  id: string
  last_contacted_at: string | null
  follow_up_on: string | null
  created_by: string | null
  created_at: string
}

export interface PeopleEvent {
  id: string
  name: string
  event_date: string
}

export type Method = 'whatsapp' | 'call' | 'email' | 'in_person'

export interface Contact {
  id: string
  method: Method
  note: string | null
  contacted_at: string
  created_by: string | null
}

export const methodNames: Record<Method, string> = {
  whatsapp: 'WhatsApp',
  call: 'Call',
  email: 'Email',
  in_person: 'In person',
}

export const foundThrough = ['event', 'book', 'online_post', 'teaching', 'mentoring', 'friend', 'other']
export const feelings = ['encouraged', 'fulfilled', 'happy', 'confused']

export async function loadPeople(): Promise<{ people: ContactPerson[]; events: PeopleEvent[] }> {
  const [people, { data: events, error }] = await Promise.all([
    loadAll<ContactPerson>('people'),
    supabase().rpc('events_for_people'),
  ])
  if (error) throw error
  people.sort((a, b) => a.full_name.localeCompare(b.full_name))
  return { people, events: events as PeopleEvent[] }
}

/** Every book anyone is connected to, A to Z. */
export const booksOf = (people: ContactPerson[]) =>
  [...new Set(people.flatMap((person) => person.books))].sort((a, b) => a.localeCompare(b))

interface Reach {
  phone: string | null
  whatsapp: string | null
  email: string | null
}

/** Finds who already has one of these numbers or this email. Made once for a whole list, because lists can be long. */
export function findSaved(people: ContactPerson[], except?: string) {
  const numbers = new Map<string, ContactPerson>()
  const emails = new Map<string, ContactPerson>()
  for (const person of people) {
    if (person.id === except) continue
    for (const number of [person.phone, person.whatsapp])
      if (number && !numbers.has(number)) numbers.set(number, person)
    if (person.email) emails.set(person.email.toLowerCase(), person)
  }
  return ({ phone, whatsapp, email }: Reach): ContactPerson | undefined =>
    numbers.get(phone ?? '') ?? numbers.get(whatsapp ?? '') ?? emails.get(email?.toLowerCase() ?? '')
}

/** The addresses that open the person's own WhatsApp, phone or email app. */
export function linksTo(person: Reach): { method: Method; href: string }[] {
  return [
    ...(person.whatsapp
      ? [{ method: 'whatsapp' as const, href: `https://wa.me/${person.whatsapp.replace(/\D/g, '')}` }]
      : []),
    ...(person.phone ? [{ method: 'call' as const, href: `tel:${person.phone}` }] : []),
    ...(person.email
      ? [{ method: 'email' as const, href: `mailto:${encodeURIComponent(person.email).replace('%40', '@')}` }]
      : []),
  ]
}
