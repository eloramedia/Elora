import { Camera, FileUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { useAuth } from '../lib/auth.tsx'
import { daysOf } from '../lib/calc.ts'
import { showChoice, showDates, today } from '../lib/format.ts'
import { personName, useLookups, type Lookups } from '../lib/lookups.tsx'
import { openReceipt, RECEIPT_ACCEPT, receiptProblem, removeReceipt, uploadReceipt } from '../lib/receipts.ts'
import { friendlyError, supabase } from '../lib/supabase.ts'
import { canAdd, choiceIcons, findTable, isShown, type EntryTable, type Field as FieldInfo } from '../lib/tables.ts'
import type { Role, Row } from '../lib/types.ts'
import { ifNotThere, InviteDialog } from './Invite.tsx'
import {
  Button,
  Choices,
  DateField,
  ErrorBox,
  Field,
  IconBadge,
  Input,
  Modal,
  Notice,
  NumberInput,
  Select,
  TextArea,
  type SelectOption,
} from './ui.tsx'

/** Every field is text while it is being typed. Empty text means nothing was entered. */
type Values = Record<string, string>

/** Choices that fit side by side, as the designs show them. Longer lists are dropdowns. */
const sideBySide = ['pay_status', 'work_type', 'status', 'billing_cycle']

const emptyChoice: Record<string, string> = {
  person: 'No one',
  event: 'No event',
  client: 'No client',
  video: 'No video record',
  choice: 'Not chosen yet',
}

/** Where the choices of a dropdown come from, so that a missing one can be added on the spot. */
const sourceOf: Partial<Record<FieldInfo['kind'], { table: string; nameField: string; many: string }>> = {
  client: { table: 'clients', nameField: 'name', many: 'clients' },
  event: { table: 'events', nameField: 'title', many: 'events' },
  video: { table: 'records', nameField: 'title', many: 'video records' },
}

function optionsFor(field: FieldInfo, saved: string, lookups: Lookups): SelectOption[] {
  const badge = (Icon: EntryTable['icon'], tint: 'red' | 'blue') => (
    <IconBadge tint={tint}>
      <Icon />
    </IconBadge>
  )
  switch (field.kind) {
    case 'person':
      // People who left stay out of new entries, but an old entry keeps showing who it was.
      return lookups.people
        .filter((person) => person.active || person.id === saved)
        .map((person) => ({ value: person.id, label: personName(person) }))
    case 'event':
      return lookups.events.map((event) => ({
        value: event.id,
        label: `${event.name} (${[event.event_date, event.end_date].filter(Boolean).join(' to ')})`,
        icon: badge(findTable('events')!.icon, 'blue'),
      }))
    case 'client':
      return lookups.clients.map((client) => ({ value: client.id, label: client.name }))
    case 'video':
      return lookups.videos.map((video) => ({
        value: video.id,
        label: video.title,
        icon: badge(findTable('records')!.icon, 'blue'),
      }))
    default:
      return (field.choices ?? []).map((choice) => ({
        value: choice,
        label: showChoice(choice),
        icon: field.name === 'category' || field.name === 'type' ? badge(choiceIcons[choice], 'red') : undefined,
      }))
  }
}

function startValues(table: EntryTable, row: Row | null, lookups: Lookups, userId: string, given: Values = {}): Values {
  return Object.fromEntries(
    table.fields.map((field) => {
      if (row) return [field.name, String(row[field.name] ?? '')]
      if (given[field.name]) return [field.name, given[field.name]]
      if (field.start === 'me') return [field.name, userId]
      if (!field.required) return [field.name, '']
      if (field.kind === 'date') return [field.name, today()]
      return [field.name, optionsFor(field, '', lookups)[0]?.value ?? '']
    }),
  )
}

/** Long enough for any event, short enough to catch a wrong year. */
const MOST_DAYS = 60

function lastDayProblem(first: string, last: string): string | null {
  if (!first || !last) return null
  if (last < first) return 'The last day is before the first day.'
  const days = daysOf(first, last).length
  return days > MOST_DAYS ? `An event can run for up to ${MOST_DAYS} days. Check the dates.` : null
}

const isNumber = (field: FieldInfo) => ['money', 'decimal', 'count'].includes(field.kind)

/** What to do when a dropdown has nothing to pick yet. */
function whenEmpty(field: FieldInfo, role: Role): string {
  const source = sourceOf[field.kind]!
  const table = findTable(source.table)!
  return canAdd(table, role)
    ? `No ${source.many} yet. Add one first.`
    : `No ${source.many} yet. Ask an admin to add one.`
}

function problemWith(field: FieldInfo, value: string, lookups: Lookups, role: Role): string | null {
  const text = value.trim()
  if (!text || text === '.') {
    if (!field.required) return null
    if (field.kind in sourceOf && optionsFor(field, '', lookups).length === 0) return whenEmpty(field, role)
    return field.whenMissing ?? `Enter the ${field.label.toLowerCase()}.`
  }
  if (field.kind === 'date' && !/^(19|20)\d\d-/.test(text)) return 'Check the year.'
  if (field.kind === 'url' && !/^https?:\/\/\S+$/i.test(text)) return 'Start the link with http:// or https://'
  if (isNumber(field) && field.min !== undefined && Number(text) < field.min) return 'Enter an amount above 0.'
  if (isNumber(field) && field.max !== undefined && Number(text) > field.max) return 'This number is too large.'
  return null
}

function toSave(field: FieldInfo, values: Values): string | number | null {
  const text = values[field.name].trim()
  if (!isShown(field, values)) return field.kind === 'money' ? 0 : null
  if (field.kind === 'count') return Number(text || 0)
  // A paid job always has a date, and it should be the person's own day.
  if (field.onlyWhen && field.kind === 'date') return text || today()
  if (!text || text === '.') return null
  return isNumber(field) ? Number(text) : text
}

interface ReceiptFieldProps {
  saved: string
  file: File | null
  error?: string
  onFile: (file: File | null) => void
  onRemoveSaved: () => void
}

function ReceiptField({ saved, file, error, onFile, onRemoveSaved }: ReceiptFieldProps) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const noteId = useId()
  const [problem, setProblem] = useState<string | null>(null)
  const message = problem ?? error

  function pick(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    // Lets the same file be picked again after it was removed.
    event.target.value = ''
    if (!chosen) return
    const wrong = receiptProblem(chosen)
    setProblem(wrong)
    if (!wrong) onFile(chosen)
  }

  return (
    <div role="group" aria-label="Receipt" aria-describedby={noteId}>
      <p aria-hidden className="mb-2 text-sm font-medium">
        Receipt
      </p>
      {(file || saved) && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 rounded-2xl bg-blue-50 px-4 py-1 text-sm font-medium dark:bg-blue-950">
          {file ? (
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
          ) : (
            <button
              type="button"
              className="min-h-11 flex-1 text-left font-medium text-blue-700 dark:text-blue-300"
              onClick={async () => setProblem(await openReceipt(saved))}
            >
              View current receipt
            </button>
          )}
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 font-medium text-brand-700 dark:text-brand-300"
            onClick={() => (file ? onFile(null) : onRemoveSaved())}
          >
            <Trash2 aria-hidden className="size-4" />
            {file ? 'Remove file' : 'Remove receipt'}
          </button>
        </div>
      )}
      <div className="flex gap-2">
        <Button
          variant="soft"
          icon={<Camera aria-hidden className="size-5" />}
          className="flex-1 rounded-2xl! px-2! text-sm!"
          onClick={() => camera.current?.click()}
        >
          Take photo
        </Button>
        <Button
          variant="soft"
          icon={<FileUp aria-hidden className="size-5" />}
          className="flex-1 rounded-2xl! px-2! text-sm!"
          onClick={() => gallery.current?.click()}
        >
          Choose file
        </Button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      <input ref={gallery} type="file" accept={RECEIPT_ACCEPT} hidden onChange={pick} />
      <p
        id={noteId}
        role={message ? 'alert' : undefined}
        className={
          message
            ? 'mt-2 text-sm font-medium text-brand-700 dark:text-brand-300'
            : 'mt-2 text-sm text-muted dark:text-blue-200'
        }
      >
        {message ?? 'JPG, PNG, WebP, HEIC or PDF, up to 10 MB'}
      </p>
    </div>
  )
}

interface RowFormProps {
  table: EntryTable
  /** The entry being changed, or null for a new one. */
  row: Row | null
  /** What a new entry already knows, such as the event it was opened from. */
  given?: Record<string, string>
  /** What the person was adding when they opened this form on top of it, such as "event". */
  returnTo?: string
  onClose: () => void
  onSaved: (row: Row) => void
}

export default function RowForm({ table, row, given, returnTo, onClose, onSaved }: RowFormProps) {
  const { user, profile, settings } = useAuth()
  const lookups = useLookups()
  const userId = user!.id
  const role = profile!.role
  const [first] = useState(() => startValues(table, row, lookups, userId, given))
  // A new entry keeps one id, so pressing Add again after a lost connection cannot save it twice.
  const [id] = useState(() => row?.id ?? crypto.randomUUID())
  const [values, setValues] = useState(first)
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Something missing from a dropdown, being added on top of this form.
  const [inviting, setInviting] = useState<{ field: FieldInfo; name: string } | null>(null)
  const [missing, setMissing] = useState<{ field: FieldInfo; table: EntryTable; given: Values } | null>(null)
  // What was just added from a dropdown, and the field to fill in next.
  const [added, setAdded] = useState<{ field: string; text: string; next?: string } | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const fields = table.fields.filter((field) => isShown(field, values))
  const dirty = file !== null || table.fields.some(({ name }) => values[name] !== first[name])

  useEffect(() => {
    bodyRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }, [errors])

  useEffect(() => {
    if (failure) bodyRef.current?.querySelector('[data-failure]')?.scrollIntoView({ block: 'nearest' })
  }, [failure])

  // Waits for the form on top to close, because that gives the focus back to its own button.
  useEffect(() => {
    if (!added) return
    const timer = setTimeout(() => {
      const box = bodyRef.current?.querySelector(`[data-field="${added.next ?? added.field}"]`)
      box?.querySelector<HTMLElement>('input, textarea, [role="combobox"]')?.focus({ preventScroll: true })
      bodyRef.current?.querySelector('[data-added]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 100)
    return () => clearTimeout(timer)
  }, [added])

  /** Says that it worked and what to do now, because the person has just come back to a half-filled form. */
  function sayWhatIsNext(field: FieldInfo, done: string) {
    const after = fields.slice(fields.indexOf(field) + 1)
    const next = after.find((other) => other.required && !values[other.name])
    const label = next?.label.toLowerCase()
    setAdded({
      field: field.name,
      next: next?.name,
      text: `${done} ${next ? `Next, enter the ${label}.` : `Check the rest, then press ${row ? 'Save changes' : 'Add'}.`}`,
    })
  }

  function change(field: FieldInfo, value: string) {
    setAdded(null)
    setValues((current) => {
      const next = { ...current, [field.name]: value }
      for (const other of table.fields) {
        // A date that has just appeared starts as today.
        const appeared = isShown(other, next) && !isShown(other, current)
        if (appeared && other.kind === 'date' && !next[other.name]) next[other.name] = today()
      }
      return next
    })
    if (errors[field.name]) {
      const { [field.name]: _fixed, ...rest } = errors
      setErrors(rest)
    }
  }

  async function pickNew(field: FieldInfo, created: Row) {
    setMissing(null)
    change(field, created.id)
    sayWhatIsNext(field, `${String(created.name ?? created.title)} is added and selected.`)
    try {
      await lookups.refresh()
    } catch {
      setFailure('It was added, but its name could not load. Check your internet. You can still save this form.')
    }
  }

  async function save() {
    if (busy) return
    const found = fields.flatMap((field) => {
      const value = values[field.name]
      const problem =
        problemWith(field, value, lookups, role) ??
        (field.notBefore ? lastDayProblem(values[field.notBefore], value) : null)
      return problem ? [[field.name, problem]] : []
    })
    setErrors(Object.fromEntries(found))
    setFailure(null)
    if (found.length > 0) return

    setBusy(true)
    const receiptField = table.fields.find((field) => field.kind === 'receipt')
    const oldPath = receiptField && row ? (row[receiptField.name] as string | null) : null
    let newPath: string | null = null
    try {
      const entry = Object.fromEntries(table.fields.map((field) => [field.name, toSave(field, values)]))
      if (receiptField && file) {
        newPath = await uploadReceipt(file, userId)
        entry[receiptField.name] = newPath
      }
      const rows = supabase().from(table.name)
      let result = row
        ? await rows.update(entry).eq('id', id).select('*')
        : await rows.insert({ id, ...entry }).select('*')
      // The first try did arrive, only its answer was lost. Save what is on screen now.
      if (!row && result.error?.code === '23505') result = await rows.update(entry).eq('id', id).select('*')
      if (result.error) throw result.error
      const saved = (result.data as Row[])[0]
      if (!saved) throw { code: '42501' }
      if (receiptField && oldPath && oldPath !== saved[receiptField.name]) void removeReceipt(oldPath)
      onSaved(saved)
    } catch (problem) {
      if (newPath) void removeReceipt(newPath)
      const message = friendlyError(problem)
      // "Linked to other records" is about deleting. Here it means that a chosen item has gone.
      const gone = (problem as { code?: string }).code === '23503'
      setFailure(gone ? 'Something you picked was deleted by someone else. Close this form and try again.' : message)
      setBusy(false)
    }
  }

  function input(field: FieldInfo) {
    const value = values[field.name]
    const error = errors[field.name]
    const wrap = { label: field.label, required: field.required, optional: field.sayOptional, hint: field.hint, error }
    const onChange = (next: string) => change(field, next)

    if (field.kind === 'receipt') {
      return (
        <ReceiptField
          saved={value}
          file={file}
          error={error}
          onFile={setFile}
          onRemoveSaved={() => change(field, '')}
        />
      )
    }
    if (field.name === table.date) {
      const event = lookups.events.find((each) => each.id === values.event_id)
      if (event?.end_date && event.end_date !== event.event_date) {
        const days = daysOf(event.event_date, event.end_date)
        const day = days.indexOf(value)
        wrap.hint =
          day < 0
            ? `Outside the event, which is ${showDates(event.event_date, event.end_date)}.`
            : `Day ${day + 1} of ${days.length} of the event.`
      }
    }
    if (field.kind === 'date' && field.required) return <DateField {...wrap} value={value} onChange={onChange} />

    let control
    if (field.kind === 'longText') {
      control = <TextArea value={value} onChange={(event) => onChange(event.target.value)} />
    } else if (isNumber(field)) {
      control = (
        <NumberInput
          value={value}
          onChange={onChange}
          decimals={field.kind === 'count' ? 0 : 2}
          symbol={field.kind === 'money' ? (settings?.currency_symbol ?? '₦') : undefined}
        />
      )
    } else if (['text', 'url', 'date'].includes(field.kind)) {
      control = (
        <Input
          type={field.kind}
          value={value}
          placeholder={field.kind === 'url' ? 'https://' : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )
    } else {
      const options = optionsFor(field, first[field.name], lookups)
      if (sideBySide.includes(field.name)) control = <Choices value={value} onChange={onChange} options={options} />
      else {
        const all = field.required ? options : [{ value: '', label: emptyChoice[field.kind] }, ...options]
        const source = sourceOf[field.kind]
        const from = source && findTable(source.table)!
        let addNew: { label: string; onPick: (searched: string) => void } | undefined
        if (source && from && canAdd(from, role)) {
          addNew = {
            label: `Add new ${from.one}`,
            onPick: (searched) => setMissing({ field, table: from, given: { [source.nameField]: searched } }),
          }
        } else if (field.kind === 'person' && role === 'admin') {
          addNew = { label: 'Invite someone new', onPick: (searched) => setInviting({ field, name: searched }) }
        } else if (field.kind === 'person' && field.required && !wrap.error) {
          wrap.hint = 'Someone missing? Ask an admin to invite them.'
        }
        if (source && options.length === 0) {
          if (!wrap.error) wrap.hint = whenEmpty(field, role)
          // With nothing to pick, adding the first one is the only thing to do here.
          if (addNew) {
            const { onPick } = addNew
            return (
              <Field {...wrap}>
                <Button
                  variant="soft"
                  icon={<Plus aria-hidden className="size-5" />}
                  onClick={() => onPick('')}
                  className="w-full rounded-2xl!"
                >
                  {addNew.label}
                </Button>
              </Field>
            )
          }
        }
        control = <Select value={value} onChange={onChange} options={all} addNew={addNew} />
        if (addNew) {
          const { label, onPick } = addNew
          return (
            <Field
              {...wrap}
              action={
                <button
                  type="button"
                  onClick={() => onPick('')}
                  className="-my-3 inline-flex min-h-11 shrink-0 items-center gap-1 text-sm whitespace-nowrap font-medium text-blue-700 underline-offset-4 hover:underline dark:text-blue-300"
                >
                  <Plus aria-hidden className="size-4" strokeWidth={3} />
                  {label}
                </button>
              }
            >
              {control}
            </Field>
          )
        }
      }
    }
    return <Field {...wrap}>{control}</Field>
  }

  return (
    <>
      <Modal
        title={`${row ? 'Edit' : 'Add'} ${table.one}`}
        onClose={onClose}
        onSubmit={save}
        dirty={dirty}
        locked={busy}
        footer={(close) => (
          <>
            <Button variant="secondary" disabled={busy} onClick={close} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" busy={busy} className="flex-2 whitespace-nowrap">
              {row ? 'Save changes' : returnTo ? 'Save and go back' : 'Add'}
            </Button>
          </>
        )}
      >
        <div ref={bodyRef} className="grid grid-cols-2 gap-x-4 gap-y-5">
          {returnTo && (
            <p className="col-span-2 rounded-2xl bg-blue-50 p-4 text-sm font-medium dark:bg-blue-950">
              Save this {table.one} and you go straight back to your {returnTo}.
            </p>
          )}
          {fields.map((field) => (
            <div
              key={field.name}
              data-field={field.name}
              className={field.kind === 'count' ? 'min-w-0' : 'col-span-2 min-w-0'}
            >
              {input(field)}
              {added?.field === field.name && (
                <div data-added className="mt-3">
                  <Notice>{added.text}</Notice>
                </div>
              )}
            </div>
          ))}
          {failure && (
            <div data-failure className="col-span-2">
              <ErrorBox>{failure}</ErrorBox>
            </div>
          )}
        </div>
      </Modal>
      {inviting && (
        <InviteDialog
          name={inviting.name}
          onClose={() => setInviting(null)}
          onInvited={(id, sentTo) => {
            setInviting(null)
            if (id) {
              change(inviting.field, id)
              sayWhatIsNext(
                inviting.field,
                sentTo ? `Email sent to ${sentTo}, and they are selected. ${ifNotThere}` : 'They are selected.',
              )
            } else setFailure('The invite was sent, but the name could not load. Close this form and open it again.')
          }}
        />
      )}
      {missing && (
        <RowForm
          table={missing.table}
          row={null}
          given={missing.given}
          returnTo={table.one}
          onClose={() => setMissing(null)}
          onSaved={(created) => void pickNew(missing.field, created)}
        />
      )}
    </>
  )
}
