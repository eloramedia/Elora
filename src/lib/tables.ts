import {
  BedDouble,
  Banknote,
  Building2,
  Bus,
  CalendarDays,
  Clapperboard,
  Package,
  ReceiptText,
  Repeat,
  Shapes,
  ShoppingBag,
  TrendingUp,
  Users,
  Utensils,
  Wifi,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { LinkKind } from './lookups.tsx'
import type { Profile, Role, Row } from './types.ts'

export interface Field {
  name: string
  label: string
  /** The column heading, when it differs from the label. */
  heading?: string
  kind:
    'text' | 'longText' | 'url' | 'date' | 'money' | 'decimal' | 'count' | 'choice' | 'status' | 'receipt' | LinkKind
  required?: boolean
  /** Says "(optional)" after the label. */
  sayOptional?: boolean
  hint?: string
  choices?: readonly string[]
  /** What a new entry starts with. Required dates start as today, required dropdowns on their first choice. */
  start?: string | 'me'
  /** The smallest number allowed, when 0 is not. */
  min?: number
  /** The largest number the database can hold in this column. */
  max?: number
  /** Added after the number in lists. */
  unit?: string
  /** Put before a date on phones, where there is no column heading. */
  lead?: string
  /** Left out of the form, and cleared, unless another field has this value. */
  onlyWhen?: { field: string; is: string[]; otherwise?: string }
  /** Said instead of "Enter the …" when a required field is empty. */
  whenMissing?: string
  /** The date field that this one cannot be earlier than. */
  notBefore?: string
  /** The last day, shown together with this date. */
  until?: string
}

export interface EntryTable {
  /** The table in the database, also used in the page address. */
  name: string
  title: string
  /** One entry, in lower case: "Add expense", "Delete this expense?" */
  one: string
  description: string
  icon: LucideIcon
  tint: 'red' | 'blue'
  fields: Field[]
  /** Field names, in the order the list shows them. */
  columns: string[]
  /** The date used for sorting. Lists without a month switcher set `byMonth` to false. */
  date?: string
  byMonth: boolean
  /** The money field added up for the month, and what to call it. */
  total?: { field: string; label: string }
  /** What a phone shows on a closed row. The second line joins the parts that are filled in. */
  phone: { title: string; lines: string[]; amount?: string; status?: string }
  /** managed: admin and finance. own: members and, for `work`, finance change only what they added. */
  rule: 'managed' | 'money' | 'work'
  deleteNote?: string
  /** Roles that never see this list. */
  hiddenFrom?: Role[]
}

const MONEY_MAX = 999_999_999_999.99
const COUNT_MAX = 2_147_483_647

const event: Field = { name: 'event_id', label: 'Event', kind: 'event', sayOptional: true }
const notes: Field = { name: 'notes', label: 'Notes', kind: 'longText' }
const receipt: Field = { name: 'receipt_url', label: 'Receipt', kind: 'receipt' }
const money = (name: string, label: string): Field => ({ name, label, kind: 'money', required: true, max: MONEY_MAX })
const count = (name: string, label: string): Field => ({ name, label, kind: 'count', max: COUNT_MAX })

export const tables: EntryTable[] = [
  {
    name: 'expenses',
    title: 'Expenses',
    one: 'expense',
    description: 'Food, transport, data, tools and other spending',
    icon: ReceiptText,
    tint: 'red',
    fields: [
      { name: 'date', label: 'Date', kind: 'date', required: true },
      {
        name: 'category',
        label: 'Category',
        kind: 'choice',
        required: true,
        choices: ['food', 'transport', 'data', 'tools', 'equipment', 'other'],
      },
      money('amount', 'Amount'),
      { name: 'paid_by', label: 'Paid by', kind: 'person', start: 'me', hint: 'Who paid for it.' },
      event,
      receipt,
      notes,
    ],
    columns: ['date', 'category', 'amount', 'paid_by', 'event_id', 'receipt_url'],
    date: 'date',
    byMonth: true,
    total: { field: 'amount', label: 'Spent this month' },
    phone: { title: 'category', lines: ['date', 'event_id', 'notes'], amount: 'amount' },
    rule: 'money',
  },
  {
    name: 'events',
    title: 'Events',
    one: 'event',
    description: 'Events covered and the fee charged',
    icon: CalendarDays,
    tint: 'blue',
    fields: [
      { name: 'client_id', label: 'Client', kind: 'client', hint: 'The church, company or person it is for.' },
      {
        name: 'title',
        label: 'Program title',
        kind: 'text',
        required: true,
        hint: 'What the event is called, such as Youth Conference or Wedding.',
      },
      { name: 'event_date', label: 'Event date', kind: 'date', required: true, until: 'end_date' },
      {
        name: 'end_date',
        label: 'Last day',
        kind: 'date',
        sayOptional: true,
        hint: 'Only if it runs for more than one day.',
        notBefore: 'event_date',
      },
      { name: 'location', label: 'Location', kind: 'text' },
      {
        name: 'work_type',
        label: 'Paid or voluntary',
        kind: 'status',
        required: true,
        choices: ['paid_event', 'voluntary'],
        hint: 'Voluntary means no fee is owed. Its costs still count.',
      },
      {
        ...money('fee_charged', 'Fee charged'),
        hint: 'Not agreed yet? Enter 0 and change it later.',
        whenMissing: 'Enter the fee, or choose Voluntary above if there is no fee.',
        onlyWhen: { field: 'work_type', is: ['paid_event'], otherwise: 'Voluntary' },
      },
      notes,
    ],
    columns: ['event_date', 'title', 'client_id', 'location', 'fee_charged'],
    date: 'event_date',
    byMonth: true,
    total: { field: 'fee_charged', label: 'Fees this month' },
    phone: { title: 'title', lines: ['client_id', 'event_date', 'location'], amount: 'fee_charged' },
    rule: 'managed',
    deleteNote: 'Its costs and videos stay, and are linked again if you bring it back.',
  },
  {
    name: 'client_payments',
    title: 'Client payments',
    one: 'client payment',
    description: 'Money clients have paid you for an event',
    icon: Banknote,
    tint: 'blue',
    fields: [
      { ...event, required: true, sayOptional: false },
      { ...money('amount', 'Amount received'), min: 0.01 },
      { name: 'paid_on', label: 'Date received', kind: 'date', required: true },
      notes,
    ],
    columns: ['paid_on', 'event_id', 'amount', 'notes'],
    date: 'paid_on',
    byMonth: true,
    total: { field: 'amount', label: 'Received this month' },
    phone: { title: 'event_id', lines: ['paid_on', 'notes'], amount: 'amount' },
    rule: 'managed',
    hiddenFrom: ['member'],
  },
  {
    name: 'assignments',
    title: 'Assignments',
    one: 'assignment',
    description: 'Who did what job, when, and their pay',
    icon: Users,
    tint: 'red',
    fields: [
      { ...event, required: true, sayOptional: false },
      { name: 'record_id', label: 'Video record', kind: 'video', sayOptional: true },
      { name: 'team_member_id', label: 'Team member', kind: 'person', required: true },
      {
        name: 'job_role',
        label: 'Job role',
        kind: 'choice',
        required: true,
        choices: ['shooter', 'editor', 'producer', 'driver', 'assistant', 'other'],
      },
      {
        name: 'task_description',
        label: 'Task description',
        kind: 'text',
        hint: 'What they did, such as Filmed the opening.',
      },
      { name: 'date_done', label: 'Date done', kind: 'date', required: true },
      { name: 'hours_worked', label: 'Hours worked', kind: 'decimal', sayOptional: true, max: 9999.99 },
      {
        name: 'pay_status',
        label: 'Pay status',
        kind: 'status',
        required: true,
        choices: ['unpaid', 'paid', 'voluntary'],
        hint: 'Voluntary means they worked for free.',
      },
      {
        ...money('pay_amount', 'Pay amount'),
        whenMissing: 'Enter the pay, or choose Voluntary above if they worked for free.',
        onlyWhen: { field: 'pay_status', is: ['unpaid', 'paid'] },
      },
      {
        name: 'paid_date',
        label: 'Paid date',
        kind: 'date',
        hint: 'Left empty, it is saved as today.',
        onlyWhen: { field: 'pay_status', is: ['paid'] },
      },
      notes,
    ],
    columns: ['date_done', 'team_member_id', 'job_role', 'event_id', 'pay_amount', 'pay_status'],
    date: 'date_done',
    byMonth: true,
    total: { field: 'pay_amount', label: 'Pay this month' },
    phone: { title: 'team_member_id', lines: ['job_role', 'date_done'], amount: 'pay_amount', status: 'pay_status' },
    rule: 'managed',
  },
  {
    name: 'records',
    title: 'Video records',
    one: 'video record',
    description: 'Videos planned, shot, editing and delivered',
    icon: Clapperboard,
    tint: 'blue',
    fields: [
      {
        name: 'title',
        label: 'Video title',
        heading: 'Title',
        kind: 'text',
        required: true,
        hint: 'What you call this video, such as Wedding highlights.',
      },
      event,
      {
        name: 'status',
        label: 'Status',
        kind: 'status',
        required: true,
        choices: ['planned', 'shot', 'editing', 'delivered'],
      },
      { name: 'shoot_date', label: 'Shoot date', kind: 'date' },
      { name: 'delivery_date', label: 'Delivery date', kind: 'date' },
      {
        name: 'duration_minutes',
        label: 'Duration (minutes)',
        heading: 'Duration',
        kind: 'decimal',
        max: 999_999.99,
        unit: 'min',
      },
      notes,
    ],
    columns: ['shoot_date', 'title', 'event_id', 'status', 'duration_minutes', 'delivery_date'],
    date: 'shoot_date',
    byMonth: true,
    phone: { title: 'title', lines: ['event_id'], status: 'status' },
    rule: 'work',
    deleteNote: 'Its metrics go and come back with it.',
  },
  {
    name: 'video_metrics',
    title: 'Video metrics',
    one: 'video metric',
    description: 'Views, likes, comments and shares per platform',
    icon: TrendingUp,
    tint: 'blue',
    fields: [
      { name: 'record_id', label: 'Video record', kind: 'video', required: true },
      {
        name: 'platform',
        label: 'Platform',
        kind: 'choice',
        required: true,
        choices: ['TikTok', 'Instagram', 'YouTube', 'Facebook', 'X', 'LinkedIn', 'Other'],
      },
      { name: 'video_url', label: 'Video link', kind: 'url' },
      count('views', 'Views'),
      count('likes', 'Likes'),
      count('comments', 'Comments'),
      count('shares', 'Shares'),
      { name: 'date_checked', label: 'Date checked', kind: 'date', required: true },
    ],
    columns: ['date_checked', 'record_id', 'platform', 'views', 'likes', 'comments', 'shares'],
    date: 'date_checked',
    byMonth: true,
    phone: { title: 'record_id', lines: ['platform', 'date_checked'], amount: 'views' },
    rule: 'work',
  },
  {
    name: 'logistics',
    title: 'Logistics',
    one: 'logistics entry',
    description: 'Transport, food and accommodation for events',
    icon: Bus,
    tint: 'red',
    fields: [
      { name: 'date', label: 'Date', kind: 'date', required: true },
      {
        name: 'type',
        label: 'Type',
        kind: 'choice',
        required: true,
        choices: ['transport', 'food', 'accommodation', 'other'],
      },
      money('amount', 'Amount'),
      event,
      { name: 'description', label: 'Description', kind: 'longText' },
    ],
    columns: ['date', 'type', 'amount', 'event_id', 'description'],
    date: 'date',
    byMonth: true,
    total: { field: 'amount', label: 'Spent this month' },
    phone: { title: 'type', lines: ['date', 'event_id'], amount: 'amount' },
    rule: 'money',
  },
  {
    name: 'purchases',
    title: 'Purchases',
    one: 'purchase',
    description: 'Equipment and items bought',
    icon: ShoppingBag,
    tint: 'red',
    fields: [
      { name: 'item', label: 'Item', kind: 'text', required: true, hint: 'What you bought, such as Memory card.' },
      { name: 'vendor', label: 'Vendor', kind: 'text', hint: 'The shop or person you bought it from.' },
      money('cost', 'Cost'),
      { name: 'purchase_date', label: 'Purchase date', kind: 'date', required: true },
      { name: 'assigned_to', label: 'Assigned to', kind: 'person', hint: 'Who keeps or uses it.' },
      event,
      receipt,
    ],
    columns: ['purchase_date', 'item', 'vendor', 'cost', 'assigned_to', 'receipt_url'],
    date: 'purchase_date',
    byMonth: true,
    total: { field: 'cost', label: 'Spent this month' },
    phone: { title: 'item', lines: ['purchase_date', 'vendor'], amount: 'cost' },
    rule: 'money',
  },
  {
    name: 'subscriptions',
    title: 'Subscriptions',
    one: 'subscription',
    description: 'Tools like CapCut, and data plans',
    icon: Repeat,
    tint: 'red',
    fields: [
      { name: 'tool_name', label: 'Tool name', kind: 'text', required: true, hint: 'e.g. CapCut, MTN data' },
      { name: 'plan', label: 'Plan', kind: 'text', hint: 'e.g. Monthly bundle' },
      money('cost', 'Cost'),
      { name: 'billing_cycle', label: 'Billing cycle', kind: 'choice', required: true, choices: ['monthly', 'yearly'] },
      { name: 'start_date', label: 'Start date', kind: 'date', required: true },
      { name: 'renewal_date', label: 'Renewal date', kind: 'date', lead: 'renews' },
      { name: 'status', label: 'Status', kind: 'status', required: true, choices: ['active', 'cancelled'] },
      notes,
    ],
    columns: ['tool_name', 'plan', 'cost', 'billing_cycle', 'renewal_date', 'status'],
    date: 'start_date',
    byMonth: false,
    phone: { title: 'tool_name', lines: ['billing_cycle', 'renewal_date'], amount: 'cost', status: 'status' },
    rule: 'money',
  },
  {
    name: 'clients',
    title: 'Clients',
    one: 'client',
    description: 'Churches, companies and people you work for',
    icon: Building2,
    tint: 'blue',
    fields: [
      {
        name: 'name',
        label: 'Client name',
        heading: 'Name',
        kind: 'text',
        required: true,
        hint: 'Such as Grace Church or Zenith Foods.',
      },
      {
        name: 'client_type',
        label: 'Client type',
        heading: 'Type',
        kind: 'choice',
        hint: 'So you can compare churches, companies and others.',
        choices: ['church', 'company', 'program', 'channel', 'person', 'other'],
      },
      { name: 'contact', label: 'Contact (phone / email)', heading: 'Contact', kind: 'text' },
      notes,
    ],
    columns: ['name', 'client_type', 'contact', 'notes'],
    byMonth: false,
    phone: { title: 'name', lines: ['client_type', 'contact'] },
    rule: 'managed',
  },
]

export function findTable(name: string | undefined): EntryTable | undefined {
  return tables.find((table) => table.name === name)
}

export function fieldOf(table: EntryTable, name: string): Field {
  return table.fields.find((field) => field.name === name)!
}

/** Whether a field belongs to an entry with these values. */
export const isShown = ({ onlyWhen }: Pick<Field, 'onlyWhen'>, values: Record<string, unknown>) =>
  !onlyWhen || onlyWhen.is.includes(String(values[onlyWhen.field]))

/** The page with everything about an entry, for the lists that have one. */
export function detailsPage(table: EntryTable, row: Row, role: Role): string | null {
  if (table.name === 'events') return `/events/${row.id}`
  return table.name === 'clients' && role !== 'member' ? `/clients/${row.id}` : null
}

/** Icons for choices that have one, used in dropdowns and on phone rows. */
export const choiceIcons: Record<string, LucideIcon> = {
  food: Utensils,
  transport: Bus,
  data: Wifi,
  tools: Wrench,
  equipment: Package,
  accommodation: BedDouble,
  other: Shapes,
}

/** Lists whose names appear in dropdowns on other lists. */
export const namedTables = ['events', 'clients', 'records']

export const canSee = (table: EntryTable, role: Role) => !table.hiddenFrom?.includes(role)

// These two only decide which buttons show. The database enforces the same rules itself.
export function canAdd(table: EntryTable, role: Role): boolean {
  return role === 'admin' || role === 'finance' || (role === 'member' && table.rule !== 'managed')
}

export function canChange(table: EntryTable, row: Row, { id, role }: Profile): boolean {
  if (role === 'viewer' || role === 'follow_up') return false
  if (role === 'admin') return true
  if (role === 'finance' && table.rule !== 'work') return true
  return table.rule !== 'managed' && row.created_by === id
}

/** Newest first with undated rows last, or A to Z for a list without dates. */
export function sortRows(table: EntryTable, rows: Row[]): Row[] {
  const { date } = table
  if (!date) return rows.toSorted((a, b) => String(a.name).localeCompare(String(b.name)))
  return rows.toSorted(
    (a, b) => String(b[date] ?? '').localeCompare(String(a[date] ?? '')) || b.created_at.localeCompare(a.created_at),
  )
}
