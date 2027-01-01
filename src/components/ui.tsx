import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Inbox,
  LoaderCircle,
  Plus,
  Search,
  X,
} from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type FormEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react'
import { format, parseISO, subDays } from 'date-fns'

function cx(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(' ')
}

/* ---------- Button ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'danger' | 'ghost'

const buttonLooks: Record<ButtonVariant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700',
  secondary:
    'bg-white text-navy ring-1 ring-inset ring-blue-200 hover:text-brand-700 hover:ring-blue-300 dark:bg-transparent dark:text-blue-50 dark:ring-blue-800 dark:hover:text-brand-300',
  soft: 'bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900 dark:text-blue-100 dark:hover:bg-blue-800',
  danger: 'bg-brand-700 text-white hover:bg-brand-800',
  ghost: 'text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  /** Shows a spinner and stops further presses while work is under way. */
  busy?: boolean
  icon?: ReactNode
}

export function Button({
  variant = 'primary',
  busy = false,
  icon,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cx(
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-bold transition duration-150 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-60',
        buttonLooks[variant],
        className,
      )}
      {...rest}
    >
      {busy ? <LoaderCircle aria-hidden className="size-5 shrink-0 animate-spin" /> : icon}
      {children}
    </button>
  )
}

/** A round button that holds only an icon, so it needs a label for screen readers. */
export function IconButton({
  label,
  plain = false,
  className,
  children,
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  label: string
  /** Leaves out the thin ring, for use inside fields and dialogs. */
  plain?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-navy transition hover:bg-blue-50 active:scale-[0.96] dark:text-blue-50 dark:hover:bg-blue-950',
        !plain && 'ring-1 ring-blue-100 ring-inset dark:ring-blue-900',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

/* ---------- Fields ---------- */

interface FieldInfo {
  id: string
  labelId: string
  describedBy?: string
  invalid: boolean
  required: boolean
}

const FieldContext = createContext<FieldInfo | null>(null)

interface FieldProps {
  label: string
  required?: boolean
  optional?: boolean
  hint?: string
  error?: string
  /** Keeps the label for screen readers only, where the place on the page already says it. */
  hideLabel?: boolean
  /** A small button on the right of the label. */
  action?: ReactNode
  children: ReactNode
}

/** Joins a label, hint and error to the one Input, TextArea or Select inside it. */
export function Field({
  label,
  required = false,
  optional = false,
  hint,
  error,
  action,
  hideLabel,
  children,
}: FieldProps) {
  const id = useId()
  const describedBy = cx(hint && `${id}-hint`, error && `${id}-error`) || undefined
  return (
    <FieldContext value={{ id, labelId: `${id}-label`, describedBy, invalid: Boolean(error), required }}>
      <div className="min-w-0">
        <div className={hideLabel ? 'sr-only' : 'mb-2 flex items-center justify-between gap-3'}>
          <label id={`${id}-label`} htmlFor={id} className="block text-sm font-bold">
            {label}
            {required && (
              <span aria-hidden className="text-brand-600 dark:text-brand-400">
                {' *'}
              </span>
            )}
            {optional && <span className="font-medium text-muted dark:text-blue-200"> (optional)</span>}
          </label>
          {action}
        </div>
        {children}
        {hint && (
          <p id={`${id}-hint`} className="mt-2 text-sm text-muted dark:text-blue-200">
            {hint}
          </p>
        )}
        {error && (
          <p id={`${id}-error`} className="mt-2 text-sm font-semibold text-brand-700 dark:text-brand-300">
            {error}
          </p>
        )}
      </div>
    </FieldContext>
  )
}

function fieldProps(field: FieldInfo | null) {
  return field
    ? {
        id: field.id,
        required: field.required,
        'aria-describedby': field.describedBy,
        'aria-invalid': field.invalid || undefined,
      }
    : {}
}

const fieldLook =
  'w-full min-w-0 rounded-2xl border-2 border-transparent bg-blue-50 px-4 text-base font-medium text-navy outline-none transition-colors focus:border-blue-600 focus:bg-white aria-invalid:border-brand-600 disabled:opacity-60 dark:bg-blue-950 dark:text-blue-50 dark:focus:border-blue-400 dark:focus:bg-navy-dark dark:aria-invalid:border-brand-400'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Shown inside the field on the left, such as a currency sign. */
  lead?: ReactNode
  /** Shown inside the field on the right, such as a show-password button. */
  trail?: ReactNode
  /** Large and right-aligned, for amounts. */
  money?: boolean
}

export function Input({ lead, trail, money = false, className, type = 'text', onWheel, ...rest }: InputProps) {
  const field = useContext(FieldContext)
  return (
    <div className="relative">
      {lead && (
        <span className="pointer-events-none absolute inset-y-0 left-4 flex items-center font-bold text-muted dark:text-blue-200">
          {lead}
        </span>
      )}
      <input
        {...fieldProps(field)}
        type={type}
        // A turning mouse wheel would otherwise change the number.
        onWheel={(event) => {
          if (type === 'number') event.currentTarget.blur()
          onWheel?.(event)
        }}
        className={cx(
          fieldLook,
          'h-13 appearance-none',
          Boolean(lead) && 'pl-11',
          Boolean(trail) && 'pr-14',
          money && 'text-right text-xl! font-extrabold!',
          className,
        )}
        {...rest}
      />
      {trail && <span className="absolute inset-y-0 right-1 flex items-center">{trail}</span>}
    </div>
  )
}

export function TextArea({ className, rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const field = useContext(FieldContext)
  return <textarea {...fieldProps(field)} rows={rows} className={cx(fieldLook, 'block py-3', className)} {...rest} />
}

/** A password field with a button that shows or hides what was typed. */
export function PasswordInput(props: Omit<InputProps, 'type' | 'trail' | 'lead' | 'money'>) {
  const [shown, setShown] = useState(false)
  const Icon = shown ? EyeOff : Eye
  return (
    <Input
      {...props}
      type={shown ? 'text' : 'password'}
      trail={
        <IconButton plain label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>
          <Icon aria-hidden className="size-5" />
        </IconButton>
      }
    />
  )
}

/** Keeps only what belongs in a number: digits, and one dot when decimals are allowed. */
function cleanNumber(text: string, decimals: number): string {
  const [whole, ...rest] = text.replace(/[^\d.]/g, '').split('.')
  const start = whole.replace(/^0+(?=\d)/, '')
  return decimals > 0 && rest.length > 0 ? `${start}.${rest.join('').slice(0, decimals)}` : start
}

function withCommas(value: string): string {
  const [whole, fraction] = value.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',')
  return fraction === undefined ? grouped : `${grouped || '0'}.${fraction}`
}

interface NumberInputProps {
  /** Plain digits, such as "20000.50". Commas are only for show. */
  value: string
  onChange: (value: string) => void
  decimals?: number
  /** A currency sign. Makes the field large, for amounts. */
  symbol?: string
  disabled?: boolean
}

/** A text field with the number keypad, so a mouse wheel can never change the amount. */
export function NumberInput({ value, onChange, decimals = 0, symbol, disabled }: NumberInputProps) {
  const [editing, setEditing] = useState(false)
  return (
    <Input
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      autoComplete="off"
      lead={symbol}
      money={Boolean(symbol)}
      disabled={disabled}
      value={editing ? value : withCommas(value)}
      onFocus={() => setEditing(true)}
      onBlur={() => setEditing(false)}
      onChange={(event) => onChange(cleanNumber(event.target.value, decimals))}
      className={symbol ? undefined : 'text-right'}
    />
  )
}

const choiceLook =
  'relative flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl bg-white text-center ring-1 ring-blue-200 ring-inset has-checked:ring-2 has-checked:ring-navy has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:bg-navy-dark dark:ring-blue-800 dark:has-checked:ring-blue-200 dark:has-focus-visible:outline-blue-400'

interface ChoicesProps {
  value: string
  onChange: (value: string) => void
  options: { value: string; label: ReactNode }[]
  className?: string
}

/** Up to five choices side by side. The arrow keys move between them. */
export function Choices({ value, onChange, options, className = 'h-13 text-sm' }: ChoicesProps) {
  const field = useContext(FieldContext)
  const name = useId()
  return (
    <div
      role="radiogroup"
      aria-labelledby={field?.labelId}
      aria-describedby={field?.describedBy}
      className="flex gap-1.5"
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            choiceLook,
            className,
            option.value === value ? 'font-extrabold' : 'font-semibold text-muted dark:text-blue-200',
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}

const RECENT_DAYS = 5

interface DateFieldProps extends Omit<FieldProps, 'children' | 'action'> {
  /** YYYY-MM-DD, or empty. */
  value: string
  onChange: (value: string) => void
}

/** The last five days as buttons, with a calendar for any other date. */
export function DateField({ value, onChange, ...field }: DateFieldProps) {
  const [days] = useState(() => {
    const today = new Date()
    return Array.from({ length: RECENT_DAYS }, (_, back) => format(subDays(today, back), 'yyyy-MM-dd'))
  })
  const [calendar, setCalendar] = useState(false)
  const other = calendar || !days.includes(value)
  return (
    <Field
      {...field}
      action={
        <button
          type="button"
          onClick={() => {
            setCalendar(!other)
            if (other && !days.includes(value)) onChange(days[0])
          }}
          className="-my-3 inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-bold text-blue-700 dark:text-blue-300"
        >
          <CalendarDays aria-hidden className="size-4" />
          {other ? 'Recent days' : 'Other date'}
        </button>
      }
    >
      {other ? (
        <Input type="date" value={value} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Choices
          value={value}
          onChange={onChange}
          className="h-15 font-semibold"
          options={days.map((day, back) => ({
            value: day,
            label: (
              <>
                <span className="text-lg leading-tight font-extrabold text-navy dark:text-blue-50">
                  {parseISO(day).getDate()}
                </span>
                <span className="text-[0.6875rem] text-muted dark:text-blue-200">
                  {back === 0 ? 'Today' : back === 1 ? 'Yesterday' : format(parseISO(day), 'EEE')}
                </span>
              </>
            ),
          }))}
        />
      )}
    </Field>
  )
}

/* ---------- Switch ---------- */

interface SwitchProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function Switch({ label, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="group flex h-11 w-13 shrink-0 items-center rounded-full"
    >
      <span className="flex h-7.5 w-full items-center rounded-full bg-[#8390b0] p-0.75 transition-colors group-aria-checked:bg-blue-600">
        <span className="size-6 rounded-full bg-white transition-transform group-aria-checked:translate-x-5.5" />
      </span>
    </button>
  )
}

/* ---------- Select ---------- */

export interface SelectOption {
  value: string
  label: string
  icon?: ReactNode
}

interface SelectProps {
  value: string
  onChange: (value: string) => void
  options: SelectOption[]
  placeholder?: string
  disabled?: boolean
  /** A last line that is always there, for adding something the list does not have yet. */
  addNew?: { label: string; onPick: (searched: string) => void }
}

const ADD_NEW = '+new'
const SEARCH_ABOVE = 10
const LIST_MAX_HEIGHT = 320
const LIST_GAP = 8

export function Select({ value, onChange, options, placeholder = 'Choose', disabled, addNew }: SelectProps) {
  const field = useContext(FieldContext)
  const listId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [position, setPosition] = useState<CSSProperties>({})

  const searchable = options.length > SEARCH_ABOVE
  const wanted = query.trim().toLowerCase()
  const found = wanted ? options.filter((option) => option.label.toLowerCase().includes(wanted)) : options
  const shown = addNew
    ? [...found, { value: ADD_NEW, label: addNew.label, icon: <Plus aria-hidden className="size-5 shrink-0" /> }]
    : found
  const chosen = options.find((option) => option.value === value)
  const activeId = open && shown[active] ? `${listId}-${active}` : undefined

  function openList() {
    setQuery('')
    setActive(
      Math.max(
        0,
        options.findIndex((option) => option.value === value),
      ),
    )
    setOpen(true)
  }

  function closeList() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function pick(option: SelectOption | undefined) {
    if (!option) return
    if (addNew && option.value === ADD_NEW) {
      closeList()
      addNew.onPick(query.trim())
      return
    }
    if (option.value !== value) onChange(option.value)
    closeList()
  }

  // The browser's top layer keeps the list above dialogs and never cuts it off.
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!open || !panel) return
    panel.showPopover()

    function place() {
      const button = buttonRef.current
      if (!button || !panel) return
      const box = button.getBoundingClientRect()
      const below = window.innerHeight - box.bottom - LIST_GAP * 2
      const above = box.top - LIST_GAP * 2
      const needed = Math.min(panel.scrollHeight, LIST_MAX_HEIGHT)
      const upwards = below < needed && above > below
      setPosition({
        left: box.left,
        width: box.width,
        maxHeight: Math.min(LIST_MAX_HEIGHT, upwards ? above : below),
        ...(upwards ? { bottom: window.innerHeight - box.top + LIST_GAP } : { top: box.bottom + LIST_GAP }),
      })
    }

    place()
    searchRef.current?.focus()

    function closeOutside(event: PointerEvent) {
      const target = event.target as Node
      if (!panel?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false)
    }
    function follow(event: Event) {
      if (!panel?.contains(event.target as Node)) place()
    }
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', place)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', place)
    }
  }, [open])

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])

  function onKeyDown(event: KeyboardEvent) {
    const typing = event.target === searchRef.current
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openList()
      }
      return
    }
    if (event.key === 'Tab') {
      // Focus returns to the field first, so Tab carries on from there.
      closeList()
      return
    }
    if (event.key === ' ' && typing) return
    const last = shown.length - 1
    const actions: Record<string, () => void> = {
      ArrowDown: () => setActive(Math.min(last, active + 1)),
      ArrowUp: () => setActive(Math.max(0, active - 1)),
      Enter: () => pick(shown[active]),
      ' ': () => pick(shown[active]),
      Escape: closeList,
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    event.stopPropagation()
    action()
  }

  const comboProps = {
    role: 'combobox',
    'aria-haspopup': 'listbox',
    'aria-expanded': open,
    'aria-controls': open ? listId : undefined,
    'aria-activedescendant': activeId,
  } as const

  return (
    <div onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        type="button"
        id={field?.id}
        disabled={disabled}
        {...comboProps}
        aria-labelledby={field?.labelId}
        aria-describedby={field?.describedBy}
        aria-invalid={field?.invalid || undefined}
        aria-required={field?.required || undefined}
        onClick={() => (open ? closeList() : openList())}
        className="flex h-13 w-full min-w-0 items-center gap-3 rounded-2xl bg-white px-4 text-left text-base font-medium ring-1 ring-inset ring-blue-300 transition-shadow focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:outline-none aria-expanded:ring-2 aria-expanded:ring-blue-600 aria-invalid:ring-2 aria-invalid:ring-brand-600 disabled:opacity-60 dark:bg-navy-dark dark:ring-blue-700 dark:focus-visible:ring-blue-400 dark:aria-expanded:ring-blue-400"
      >
        {chosen?.icon}
        <span className={cx('min-w-0 flex-1 truncate', !chosen && 'text-muted dark:text-blue-200')}>
          {chosen?.label ?? placeholder}
        </span>
        <ChevronDown
          aria-hidden
          className={cx('size-5 shrink-0 text-muted transition-transform dark:text-blue-200', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          ref={panelRef}
          popover="manual"
          style={position}
          className="fixed inset-auto m-0 animate-fade flex-col overflow-hidden rounded-2xl border border-blue-200 bg-white p-0 text-navy shadow-soft open:flex dark:border-blue-800 dark:bg-blue-950 dark:text-blue-50"
        >
          {searchable && (
            <div className="relative shrink-0 border-b border-blue-100 dark:border-blue-900">
              <Search aria-hidden className="absolute top-3.5 left-4 size-5 text-muted dark:text-blue-200" />
              <input
                ref={searchRef}
                {...comboProps}
                aria-label="Search the list"
                aria-autocomplete="list"
                autoComplete="off"
                placeholder="Search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setActive(0)
                }}
                className="h-12 w-full bg-transparent pr-4 pl-12 text-base outline-none"
              />
            </div>
          )}
          <ul id={listId} role="listbox" aria-labelledby={field?.labelId} className="min-h-0 overflow-y-auto p-2">
            {shown.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                onPointerMove={() => setActive(index)}
                // Keeps focus where it is, so the keyboard still works after a press.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(option)}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 font-medium',
                  index === active && 'bg-blue-100 dark:bg-blue-900',
                  option.value === value && 'font-bold',
                  // Stays in view however long the list is.
                  option.value === ADD_NEW && 'sticky -bottom-2 font-bold text-blue-700 dark:text-blue-300',
                  option.value === ADD_NEW && index !== active && 'bg-white dark:bg-blue-950',
                )}
              >
                {option.icon}
                <span className="min-w-0 flex-1">{option.label}</span>
                {option.value === value && (
                  <Check aria-hidden className="size-5 shrink-0 text-brand-600 dark:text-brand-400" />
                )}
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <p role="status" className="px-5 pb-5 text-sm text-muted dark:text-blue-200">
              No matches for your search.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------- Cards and numbers ---------- */

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section
      className={cx(
        'animate-rise rounded-3xl border border-blue-100 bg-white p-5 shadow-soft sm:p-6 dark:border-blue-900 dark:bg-blue-950/50',
        className,
      )}
    >
      {children}
    </section>
  )
}

type Tint = 'red' | 'blue' | 'pale'

const statLooks: Record<Tint, string> = {
  red: 'bg-brand-100 dark:bg-brand-950',
  blue: 'bg-blue-100 dark:bg-blue-900',
  pale: 'bg-blue-50 dark:bg-blue-950',
}

interface StatProps {
  title: string
  value: string
  hint?: string
  tint?: Tint
  large?: boolean
  className?: string
}

export function Stat({ title, value, hint, tint = 'pale', large = false, className }: StatProps) {
  return (
    <div className={cx('min-w-0 animate-rise rounded-3xl p-5', statLooks[tint], className)}>
      <p className="text-sm font-semibold">{title}</p>
      <div className="@container mt-1">
        <p
          // A long amount shrinks to stay on one line, because a split number is easy to misread.
          style={{ fontSize: `min(${large ? 2.25 : 1.5}rem, ${(150 / Math.max(value.length, 1)).toFixed(2)}cqw)` }}
          className="leading-tight font-extrabold tracking-tight whitespace-nowrap tabular-nums"
        >
          {value}
        </p>
      </div>
      {hint && <p className="mt-1 text-sm text-navy/80 dark:text-blue-100">{hint}</p>}
    </div>
  )
}

/** An icon on a light red or blue circle, as used beside list rows. */
export function IconBadge({
  tint = 'red',
  large = false,
  children,
}: {
  tint?: 'red' | 'blue'
  large?: boolean
  children: ReactNode
}) {
  return (
    <span
      aria-hidden
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-extrabold',
        large ? 'size-11 [&>svg]:size-5' : 'size-8 [&>svg]:size-4',
        tint === 'red'
          ? 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300'
          : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200',
      )}
    >
      {children}
    </span>
  )
}

/* ---------- Status labels ---------- */

const green = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
const grey = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'

const statusLooks: Record<string, string> = {
  paid: green,
  delivered: green,
  active: green,
  voluntary: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-100',
  unpaid: 'bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200',
  editing: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  shot: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-100',
  planned: grey,
  created: green,
  updated: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-100',
  deleted: 'bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200',
  cancelled: grey,
  OK: green,
  Problem: 'bg-brand-100 text-brand-800 dark:bg-brand-950 dark:text-brand-200',
}

export function StatusLabel({ status }: { status: string }) {
  return (
    <span
      className={cx(
        'inline-block rounded-full px-3 py-1 text-xs font-bold first-letter:uppercase',
        statusLooks[status] ?? grey,
      )}
    >
      {status}
    </span>
  )
}

/* ---------- Table ---------- */

export interface Column<Row> {
  header: string
  cell: (row: Row) => ReactNode
  /** Numbers line up on the right with equal-width digits. */
  numeric?: boolean
}

interface TableProps<Row> {
  /** Read out by screen readers to say what the table holds. */
  caption: string
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string | number
  /** Buttons at the end of each row on computers. */
  actions?: (row: Row) => ReactNode
  /** Replaces the plain card that a phone shows for each row. */
  phoneRow?: (row: Row) => ReactNode
}

/** A table on computers. On phones each row is a card titled with its second column. */
export function Table<Row>({ caption, columns, rows, rowKey, actions, phoneRow }: TableProps<Row>) {
  const title = columns[1] ?? columns[0]
  const details = columns.filter((column) => column !== title)
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="[&>th]:bg-blue-50 [&>th:first-child]:rounded-l-2xl [&>th:last-child]:rounded-r-2xl dark:[&>th]:bg-blue-950">
              {columns.map((column) => (
                <th
                  key={column.header}
                  scope="col"
                  className={cx('px-3 py-3 font-bold text-muted dark:text-blue-200', column.numeric && 'text-right')}
                >
                  {column.header}
                </th>
              ))}
              {actions && (
                <th scope="col" className="px-3 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={rowKey(row)} className="border-b border-blue-100 last:border-0 dark:border-blue-900">
                {columns.map((column) => (
                  <td
                    key={column.header}
                    className={cx(
                      'px-3 py-3.5',
                      column.numeric ? 'text-right font-bold whitespace-nowrap tabular-nums' : 'font-medium',
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
                {actions && <td className="px-3 py-2">{actions(row)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul aria-label={caption} className="divide-y divide-blue-100 md:hidden dark:divide-blue-900">
        {rows.map((row) =>
          phoneRow ? (
            <li key={rowKey(row)}>{phoneRow(row)}</li>
          ) : (
            <li key={rowKey(row)} className="py-4 first:pt-0 last:pb-0">
              <p className="font-bold">{title.cell(row)}</p>
              <dl className="mt-2 space-y-1.5 text-sm">
                {details.map((column) => (
                  <div key={column.header} className="flex items-center justify-between gap-4">
                    <dt className="text-muted dark:text-blue-200">{column.header}</dt>
                    <dd className={cx('text-right font-bold', column.numeric && 'tabular-nums')}>{column.cell(row)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ),
        )}
      </ul>
    </>
  )
}

/* ---------- Dialogs ---------- */

interface ModalProps {
  title: string
  onClose: () => void
  /** True once the person has typed something, so closing asks first. */
  dirty?: boolean
  /** When given, the dialog is a form and a submit button in the footer calls this. */
  onSubmit?: () => void
  /** Keeps the dialog open while something is being saved. */
  locked?: boolean
  /** Stays fixed at the bottom. `close` runs the same check as the X button. */
  footer?: (close: () => void) => ReactNode
  children: ReactNode
}

/** Show it by rendering it, and close it by removing it. */
export function Modal({ title, onClose, dirty = false, onSubmit, locked = false, footer, children }: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const pressedOutside = useRef(false)
  const [asking, setAsking] = useState(false)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement
    dialog?.showModal()
    titleRef.current?.focus()
    return () => {
      dialog?.close()
      // Waits until every dialog is gone, because an open one blocks focus on the page behind.
      queueMicrotask(() => {
        if (opener instanceof HTMLElement) opener.focus()
      })
    }
  }, [])

  function requestClose() {
    if (locked) return
    if (dirty) setAsking(true)
    else onClose()
  }

  const Panel = onSubmit ? 'form' : 'div'
  const panelProps = onSubmit
    ? {
        // Each form shows its own messages beside the fields.
        noValidate: true,
        onSubmit: (event: FormEvent) => {
          event.preventDefault()
          event.stopPropagation()
          onSubmit()
        },
      }
    : {}

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          requestClose()
        }
      }}
      onCancel={(event) => {
        // The Android back button arrives here. File pickers inside the dialog also send "cancel".
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        requestClose()
      }}
      onClose={(event) => {
        // The browser can close a dialog by itself, so the app must hear about it.
        if (event.target === event.currentTarget && dialogRef.current && !dialogRef.current.open) onClose()
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedOutside.current) requestClose()
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none flex-col justify-end bg-transparent p-0 text-navy backdrop:animate-fade backdrop:bg-blue-200/90 open:flex sm:items-center sm:justify-center sm:p-6 dark:text-blue-50 dark:backdrop:bg-black/70"
    >
      <div
        aria-hidden
        className="mx-5 h-3 shrink-0 animate-sheet rounded-t-3xl bg-blue-100 sm:hidden dark:bg-blue-900"
      />
      <Panel
        {...panelProps}
        className="flex max-h-[92dvh] min-h-0 w-full animate-sheet flex-col overflow-hidden rounded-t-4xl bg-white shadow-soft sm:max-w-lg sm:rounded-4xl dark:bg-navy-dark dark:ring-1 dark:ring-blue-900"
      >
        <header className="relative shrink-0 px-16 pt-6 pb-4 text-center">
          <h2 ref={titleRef} id={titleId} tabIndex={-1} className="text-xl font-extrabold tracking-tight outline-none">
            {title}
          </h2>
          <IconButton label="Close" plain onClick={requestClose} className="absolute top-4 right-4">
            <X aria-hidden className="size-5" />
          </IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-2 sm:px-6">{children}</div>
        {footer && (
          <footer className="flex shrink-0 gap-3 px-5 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
            {footer(requestClose)}
          </footer>
        )}
      </Panel>
      {asking && (
        <ConfirmDialog
          title="Discard your changes?"
          message="What you typed will be lost."
          action="Discard"
          onConfirm={onClose}
          onCancel={() => setAsking(false)}
        />
      )}
    </dialog>
  )
}

interface ConfirmDialogProps {
  title: string
  message: string
  action: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({ title, message, action, busy, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      locked={busy}
      footer={(close) => (
        <>
          <Button variant="secondary" onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button variant="danger" busy={busy} onClick={onConfirm} className="flex-1">
            {action}
          </Button>
        </>
      )}
    >
      <p className="text-center text-muted dark:text-blue-200">{message}</p>
    </Modal>
  )
}

/* ---------- Page parts and messages ---------- */

interface PageHeaderProps {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
  /** For pages that place their buttons elsewhere on phones. */
  actionsOnComputer?: boolean
}

export function PageHeader({ title, subtitle, actions, actionsOnComputer = false }: PageHeaderProps) {
  return (
    <header className="flex animate-rise flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 text-muted dark:text-blue-200">{subtitle}</p>}
      </div>
      {actions && <div className={cx('flex-wrap gap-3', actionsOnComputer ? 'hidden md:flex' : 'flex')}>{actions}</div>}
    </header>
  )
}

export function Loading() {
  return (
    <p
      role="status"
      className="flex items-center justify-center gap-3 py-10 font-semibold text-muted dark:text-blue-200"
    >
      <LoaderCircle aria-hidden className="size-6 animate-spin text-brand-600 dark:text-brand-400" />
      Loading…
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center text-muted dark:text-blue-200">
      <Inbox aria-hidden className="size-10 text-blue-300 dark:text-blue-500" strokeWidth={1.5} />
      <p>{children}</p>
    </div>
  )
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl bg-brand-100 p-4 font-semibold text-brand-900 dark:bg-brand-950 dark:text-brand-100"
    >
      <AlertCircle aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p>{children}</p>
    </div>
  )
}

/** Green for success. Blue, with `info`, for something the person should know. */
export function Notice({ info = false, children }: { info?: boolean; children: ReactNode }) {
  const Icon = info ? AlertCircle : CheckCircle2
  return (
    <div
      role={info ? undefined : 'status'}
      className={cx(
        'flex items-start gap-3 rounded-2xl p-4 font-semibold',
        info
          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100'
          : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100',
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p>{children}</p>
    </div>
  )
}
