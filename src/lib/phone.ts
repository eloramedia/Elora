// Phone numbers are kept with their country code, so one number is always written the same way.
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min'

export const HOME_COUNTRY = 'NG'

const names = new Intl.DisplayNames('en', { type: 'region' })

/** Every country, A to Z. */
export const countries = getCountries()
  .map((code) => ({ code: code as string, name: names.of(code) ?? code, calling: `+${getCountryCallingCode(code)}` }))
  .sort((a, b) => a.name.localeCompare(b.name))

export const countryOptions = countries.map(({ code, name, calling }) => ({
  value: code,
  label: `${name} (${calling})`,
}))

const byCode = new Map(countries.map((country) => [country.code, country]))
export const countryName = (code: string | null) => (code ? (byCode.get(code)?.name ?? code) : '')

const otherNames: Record<string, string> = {
  uk: 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'great britain': 'GB',
  usa: 'US',
  'u.s.a': 'US',
  'u.s.a.': 'US',
  america: 'US',
  'united states of america': 'US',
  uae: 'AE',
  'ivory coast': 'CI',
  "cote d'ivoire": 'CI',
  'south korea': 'KR',
  'democratic republic of congo': 'CD',
  drc: 'CD',
}
const byName = new Map(countries.map((country) => [country.name.toLowerCase(), country.code]))

/** "Nigeria", "ng" or "UK" becomes a country code. */
export function readCountry(text: string): string | null {
  const name = text.trim().toLowerCase()
  if (!name) return null
  return byName.get(name) ?? otherNames[name] ?? (byCode.has(name.toUpperCase()) ? name.toUpperCase() : null)
}

interface Phone {
  number: string
  country: string | null
  /** False when the length is odd for its country, so a digit may be missing. */
  sure: boolean
}

// These share the United Kingdom's numbers, and nearly everyone with one lives in the United Kingdom.
const BRITISH = new Set(['GG', 'JE', 'IM'])

/** "0803 123 4567" in Nigeria becomes +2348031234567. Empty when it is not a phone number. */
export function readPhone(text: string, country: string): Phone | null {
  const tidy = text.trim().replace(/^00/, '+')
  const digits = tidy.replace(/\D/g, '')
  if (!digits || /[a-z]/i.test(tidy)) return null
  const local = parsePhoneNumberFromString(tidy, country as CountryCode)
  // Spreadsheets often drop the + in front of a country code.
  const abroad = tidy.startsWith('+') ? undefined : parsePhoneNumberFromString(`+${digits}`)
  const valid = [local, abroad].find((each) => each?.isValid())
  const found = valid ?? (local?.isPossible() ? local : undefined)
  if (!found) return null
  const from = found.country ?? null
  return { number: found.number, country: from && BRITISH.has(from) ? 'GB' : from, sure: Boolean(valid) }
}

/** +234 803 123 4567 */
export const showPhone = (number: string) => parsePhoneNumberFromString(number)?.formatInternational() ?? number
