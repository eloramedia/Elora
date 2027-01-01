// Alerts on this phone or computer, also when the app is closed.
import { friendlyError, supabase } from './supabase.ts'

export type PushState = 'on' | 'off' | 'blocked' | 'unsupported'

const supported = () =>
  import.meta.env.PROD && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentDevice() {
  const worker = await navigator.serviceWorker.getRegistration()
  return (await worker?.pushManager.getSubscription()) ?? null
}

/** Whether this person gets alerts on this device. Cleans up after someone else who used it before. */
export async function readPush(): Promise<PushState> {
  if (!supported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const device = await currentDevice()
  if (!device) return 'off'
  const { data, error } = await supabase().from('push_devices').select('id').eq('endpoint', device.endpoint)
  if (error) throw error
  if (data.length > 0) return 'on'
  await device.unsubscribe()
  return 'off'
}

function asBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'))
  return Uint8Array.from(text, (letter) => letter.charCodeAt(0))
}

/** Gives back a message if it did not work. */
export async function turnOnPush(): Promise<string | null> {
  try {
    // Asked first, because browsers only allow the question right after a press.
    const answer = await Notification.requestPermission()
    if (answer === 'denied') return 'Your browser is blocking alerts for this app. Allow them in its site settings.'
    if (answer !== 'granted') return 'Press Allow when your browser asks, or alerts stay off.'
    const { data: key, error } = await supabase().rpc('push_public_key')
    if (error) throw error
    if (!key) return 'Alerts are not ready yet. Try again in a minute.'
    const worker = await navigator.serviceWorker.ready
    const device = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: asBytes(key) })
    const { p256dh, auth } = device.toJSON().keys ?? {}
    const { error: problem } = await supabase().rpc('save_push_device', { endpoint: device.endpoint, p256dh, auth })
    if (problem) throw problem
    return null
  } catch (problem) {
    if (problem instanceof DOMException) {
      return 'This browser could not turn on alerts. Check your internet, or try Chrome, Edge or the installed app.'
    }
    return friendlyError(problem)
  }
}

/** Also runs on logging out, so the next person here never sees someone else's alerts. */
export async function turnOffPush(): Promise<void> {
  if (!supported()) return
  const device = await currentDevice()
  if (!device) return
  await supabase().from('push_devices').delete().eq('endpoint', device.endpoint)
  await device.unsubscribe()
}
