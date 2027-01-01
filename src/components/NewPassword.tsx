import { Check, Circle } from 'lucide-react'
import { checkPassword } from '../lib/password.ts'
import { Field, PasswordInput } from './ui.tsx'

interface Props {
  password: string
  repeat: string
  onPassword: (password: string) => void
  onRepeat: (repeat: string) => void
}

/** Both boxes for a new password, with the rule ticked off while the person types. */
export default function NewPassword({ password, repeat, onPassword, onRepeat }: Props) {
  return (
    <>
      <div>
        <Field label="New password">
          <PasswordInput
            required
            autoComplete="new-password"
            value={password}
            onChange={(event) => onPassword(event.target.value)}
          />
        </Field>
        <p className="mt-3 text-sm font-medium">Your password needs:</p>
        <ul className="mt-1.5 space-y-1 text-sm">
          {checkPassword(password).map(({ label, done }) => (
            <li
              key={label}
              className={`flex items-center gap-2 ${done ? 'font-medium text-emerald-700 dark:text-emerald-300' : 'text-muted dark:text-blue-200'}`}
            >
              {done ? (
                <Check aria-hidden className="size-4 shrink-0" strokeWidth={3} />
              ) : (
                <Circle aria-hidden className="size-4 shrink-0" />
              )}
              {label}
              {done && <span className="sr-only"> (done)</span>}
            </li>
          ))}
        </ul>
      </div>
      <Field label="Repeat new password">
        <PasswordInput
          required
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => onRepeat(event.target.value)}
        />
      </Field>
    </>
  )
}
