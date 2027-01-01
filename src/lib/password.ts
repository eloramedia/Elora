/** The owner's choice. Supabase enforces the same rule, under Authentication, Sign In / Providers, Email. */
const SHORTEST = 6

// The symbols that Supabase counts.
const SYMBOLS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~'

const rules = [
  {
    label: `At least ${SHORTEST} characters`,
    missing: `at least ${SHORTEST} characters`,
    test: (text: string) => text.length >= SHORTEST,
  },
  { label: 'A small letter (a to z)', missing: 'a small letter', test: (text: string) => /[a-z]/.test(text) },
  { label: 'A capital letter (A to Z)', missing: 'a capital letter', test: (text: string) => /[A-Z]/.test(text) },
  { label: 'A number (0 to 9)', missing: 'a number', test: (text: string) => /[0-9]/.test(text) },
  {
    label: 'A symbol, such as @ or !',
    missing: 'a symbol such as @ or !',
    test: (text: string) => [...text].some((letter) => SYMBOLS.includes(letter)),
  },
]

/** Each part of the rule, and whether this password has it. */
export const checkPassword = (password: string) => rules.map(({ label, test }) => ({ label, done: test(password) }))

/** "Your new password still needs a capital letter and a number." Empty when it is fine. */
export function passwordProblem(password: string, repeat: string): string | null {
  const needs = rules.filter(({ test }) => !test(password)).map(({ missing }) => missing)
  if (needs.length > 0) {
    const last = needs.pop()
    return `Your new password still needs ${needs.length > 0 ? `${needs.join(', ')} and ` : ''}${last}.`
  }
  return password === repeat ? null : "The two passwords don't match."
}
