import { useId } from 'react'

interface Props {
  /** Read aloud, not shown. */
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}

/** Two or three views in one pill. The arrow keys move between them. */
export default function Segments({ label, value, onChange, options }: Props) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className="flex max-w-lg rounded-full bg-blue-100 p-1 dark:bg-blue-900">
      {options.map((option) => (
        <label
          key={option.value}
          className="relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full px-1 text-center text-[0.8125rem] font-medium whitespace-nowrap sm:text-sm text-muted transition-colors has-checked:bg-white has-checked:text-blue-700 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:text-blue-200 dark:has-checked:bg-navy-dark dark:has-checked:text-white dark:has-focus-visible:outline-blue-400"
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
