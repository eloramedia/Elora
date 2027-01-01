import { supabase } from './supabase.ts'

const BUCKET = 'receipts'
const MAX_BYTES = 10 * 1024 * 1024
const LINK_SECONDS = 60

export const RECEIPT_RULE = 'Use a JPG, PNG, WebP, HEIC or PDF file up to 10 MB.'

const types: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  pdf: 'application/pdf',
}

export const RECEIPT_ACCEPT = [...new Set(Object.values(types)), '.heic', '.heif'].join(',')

/** Some computers give HEIC photos no type, so the end of the name decides then. */
function typeOf(file: File): string | undefined {
  if (file.type) return Object.values(types).find((type) => type === file.type)
  return types[file.name.split('.').pop()?.toLowerCase() ?? '']
}

export function receiptProblem(file: File): string | null {
  return typeOf(file) && file.size > 0 && file.size <= MAX_BYTES ? null : RECEIPT_RULE
}

/** Gives back where the file was saved. */
export async function uploadReceipt(file: File, userId: string): Promise<string> {
  const path = `${userId}/${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`
  const { error } = await supabase()
    .storage.from(BUCKET)
    .upload(path, file, { contentType: typeOf(file) })
  if (error) throw error
  return path
}

/** Tidying up. The entry itself is already safe, so a failure here is not worth a message. */
export async function removeReceipt(path: string): Promise<void> {
  await supabase().storage.from(BUCKET).remove([path])
}

/** Opens a receipt in a new tab. Gives back a message if that failed. */
export async function openReceipt(path: string): Promise<string | null> {
  // The tab opens straight away on the tap, because iPhones block one that opens later.
  const tab = window.open('', '_blank')
  if (!tab) return 'Your browser blocked the new tab. Allow pop-ups for this site and try again.'
  tab.opener = null
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS)
  if (error) {
    tab.close()
    return navigator.onLine
      ? 'This receipt could not be opened. Please try again.'
      : 'No connection. Check your internet and try again.'
  }
  tab.location.href = data.signedUrl
  return null
}
