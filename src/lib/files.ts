import { today } from './format.ts'
import type { Report } from './reportData.ts'

export function saveFile(name: string, content: Blob) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(content)
  link.download = name
  link.click()
  // Safari reads the file a moment after the click.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

/* ---------- CSV ---------- */

export type CsvValue = string | number | null

function csvCell(value: CsvValue): string {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  // A spreadsheet would run text that starts like this as a formula.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** `name` is the part before the date, such as "elora-profit". */
export function saveCsv(name: string, columns: string[], rows: CsvValue[][]) {
  const text = [columns, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
  // The first character tells Excel that the file is UTF-8, so ₦ and names come out right.
  saveFile(`${name}-${today()}.csv`, new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' }))
}

/* ---------- PDF ---------- */

export const PDF_FAILED = 'The PDF could not be made. Check your internet and try again.'

async function asBase64(path: string): Promise<string> {
  const response = await fetch(path)
  // A missing file comes back as the app's own page, so the type is checked as well.
  if (!response.ok || response.headers.get('content-type')?.includes('text/html')) throw new Error(path)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let text = ''
  for (let at = 0; at < bytes.length; at += 8192) text += String.fromCharCode(...bytes.subarray(at, at + 8192))
  return btoa(text)
}

/** The PDF tools and fonts load only when someone asks for a PDF. */
export async function reportFile(report: Report): Promise<File> {
  const [{ makePdf, pdfName }, regular, bold, logo] = await Promise.all([
    import('./reportPdf.ts'),
    asBase64('/fonts/report-Regular.ttf'),
    asBase64('/fonts/report-Bold.ttf'),
    asBase64('/logo.jpg'),
  ])
  const pdf = makePdf(report, { regular, bold, logo }).output('blob')
  return new File([pdf], pdfName(report), { type: 'application/pdf' })
}

/** True on devices that can hand a PDF to another app, such as WhatsApp or email. */
export function canShareFiles(): boolean {
  const probe = new File([''], 'report.pdf', { type: 'application/pdf' })
  return Boolean(navigator.canShare?.({ files: [probe] }))
}
