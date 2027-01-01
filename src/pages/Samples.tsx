import { Bus, Eye, EyeOff, Moon, Package, Plus, Sun, Trash2, Utensils, Wifi, Wrench } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import {
  Button,
  Card,
  ConfirmDialog,
  Empty,
  ErrorBox,
  Field,
  IconBadge,
  IconButton,
  Input,
  Loading,
  Modal,
  Notice,
  PageHeader,
  Select,
  Stat,
  StatusLabel,
  Table,
  TextArea,
  type Column,
  type SelectOption,
} from '../components/ui.tsx'
import { setTheme, useTheme } from '../lib/theme.ts'

const categories: SelectOption[] = [
  { value: 'food', label: 'Food', icon: <IconBadge><Utensils /></IconBadge> },
  { value: 'transport', label: 'Transport', icon: <IconBadge><Bus /></IconBadge> },
  { value: 'data', label: 'Data', icon: <IconBadge><Wifi /></IconBadge> },
  { value: 'tools', label: 'Tools', icon: <IconBadge><Wrench /></IconBadge> },
  { value: 'equipment', label: 'Equipment', icon: <IconBadge><Package /></IconBadge> },
]

const months: SelectOption[] = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December',
].map((month) => ({ value: month, label: `${month} 2027` }))

const statuses = ['paid', 'delivered', 'active', 'unpaid', 'editing', 'shot', 'planned', 'cancelled']

interface SampleRow {
  id: number
  date: string
  category: string
  amount: string
  status: string
}

const rows: SampleRow[] = [
  { id: 1, date: '9 Jan 2027', category: 'Food', amount: '₦20,000.00', status: 'paid' },
  { id: 2, date: '8 Jan 2027', category: 'Data', amount: '₦5,000.00', status: 'unpaid' },
  { id: 3, date: '5 Jan 2027', category: 'Transport', amount: '₦45,000.00', status: 'paid' },
]

const columns: Column<SampleRow>[] = [
  { header: 'Date', cell: (row) => row.date },
  { header: 'Category', cell: (row) => row.category },
  { header: 'Status', cell: (row) => <StatusLabel status={row.status} /> },
  { header: 'Amount', cell: (row) => row.amount, numeric: true },
]

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-5 text-xl font-extrabold tracking-tight">{title}</h2>
      {children}
    </Card>
  )
}

function FormDialog({ onClose }: { onClose: () => void }) {
  const [category, setCategory] = useState('food')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const dirty = category !== 'food' || amount !== '' || notes !== ''
  return (
    <Modal
      title="Sample form"
      onClose={onClose}
      dirty={dirty}
      onSubmit={onClose}
      footer={(close) => (
        <>
          <Button variant="secondary" onClick={close} className="flex-1">
            Cancel
          </Button>
          <Button type="submit" className="flex-[1.6]">
            Add
          </Button>
        </>
      )}
    >
      <div className="space-y-5">
        <Field label="Category" required>
          <Select value={category} onChange={setCategory} options={categories} />
        </Field>
        <Field label="Amount" required>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            lead="₦"
            placeholder="0.00"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            money
          />
        </Field>
        <Field label="Notes">
          <TextArea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/** Stage 1 only: every shared part in one place, so its look can be approved. */
export default function Samples() {
  const theme = useTheme()
  const [dialog, setDialog] = useState<'form' | 'confirm' | null>(null)
  const [category, setCategory] = useState('food')
  const [month, setMonth] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [working, setWorking] = useState(false)

  function showWorking() {
    setWorking(true)
    setTimeout(() => setWorking(false), 2000)
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-8 sm:py-10">
      <div className="flex items-center gap-3">
        <img src="/logo.jpg" alt="" width="44" height="44" className="size-11 rounded-full" />
        <p className="font-extrabold tracking-wide text-blue-700 dark:text-blue-400">
          ELORA <span className="text-brand-600 dark:text-brand-400">MEDIA</span>
        </p>
        <IconButton
          label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="ml-auto"
        >
          {theme === 'dark' ? <Sun aria-hidden className="size-5" /> : <Moon aria-hidden className="size-5" />}
        </IconButton>
      </div>

      <main className="space-y-6">
        <PageHeader
          title="Sample page"
          subtitle="The parts every screen is built from. The amounts are examples."
          actions={
            <Button variant="soft" icon={<Plus aria-hidden className="size-5" />} onClick={() => setDialog('form')}>
              Open a form
            </Button>
          }
        />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            large
            tint="red"
            title="Spent this month"
            value="₦810,500.00"
            hint="Expenses, purchases, logistics, team pay"
            className="col-span-2"
          />
          <Stat title="Unpaid team pay" value="₦185,000.00" hint="4 jobs still owed" />
          <Stat tint="blue" title="Events covered" value="4" hint="This month" />
        </div>

        <Section title="Buttons">
          <div className="flex flex-wrap gap-3">
            <Button busy={working} onClick={showWorking}>
              Save
            </Button>
            <Button variant="secondary">Cancel</Button>
            <Button variant="soft">Choose file</Button>
            <Button variant="danger" icon={<Trash2 aria-hidden className="size-5" />} onClick={() => setDialog('confirm')}>
              Delete
            </Button>
            <Button variant="ghost">Forgot password?</Button>
            <Button disabled>Not available</Button>
          </div>
        </Section>

        <Section title="Fields">
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Title" required>
              <Input placeholder="Type here" />
            </Field>
            <Field label="Date" required>
              <Input type="date" />
            </Field>
            <Field label="Category" required>
              <Select value={category} onChange={setCategory} options={categories} />
            </Field>
            <Field label="Month" optional hint="Long lists get a search box">
              <Select value={month} onChange={setMonth} options={months} placeholder="Choose a month" />
            </Field>
            <Field label="Password" hint="At least 10 characters">
              <Input
                type={showPassword ? 'text' : 'password'}
                autoComplete="off"
                trail={
                  <IconButton
                    label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                    plain
                  >
                    {showPassword ? <EyeOff aria-hidden className="size-5" /> : <Eye aria-hidden className="size-5" />}
                  </IconButton>
                }
              />
            </Field>
            <Field label="Amount" required error="Enter an amount of 0 or more.">
              <Input inputMode="decimal" lead="₦" defaultValue="-500" money />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Notes" optional>
                <TextArea />
              </Field>
            </div>
          </div>
        </Section>

        <Section title="Status labels">
          <div className="flex flex-wrap gap-2">
            {statuses.map((status) => (
              <StatusLabel key={status} status={status} />
            ))}
          </div>
        </Section>

        <Section title="Table">
          <Table caption="Sample expenses" columns={columns} rows={rows} rowKey={(row) => row.id} />
        </Section>

        <Section title="Messages">
          <div className="space-y-3">
            <Notice>Your changes are saved.</Notice>
            <ErrorBox>No connection. Check your internet and try again.</ErrorBox>
          </div>
          <div className="mt-3 grid sm:grid-cols-2">
            <Loading />
            <Empty>No expenses yet.</Empty>
          </div>
        </Section>
      </main>

      {dialog === 'form' && <FormDialog onClose={() => setDialog(null)} />}
      {dialog === 'confirm' && (
        <ConfirmDialog
          title="Delete this expense?"
          message="This cannot be undone."
          action="Delete"
          onConfirm={() => setDialog(null)}
          onCancel={() => setDialog(null)}
        />
      )}
    </div>
  )
}
