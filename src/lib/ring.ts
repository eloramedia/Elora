// The sound of a new alert while the app is open. It is made here, so there is no file to load.
const KEY = 'alert-sound'
let player: AudioContext | null = null

// Storage can be blocked by the browser. The choice then lasts until the page closes.
let on = readSaved()

function readSaved(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

export const isSoundOn = () => on

export function setSound(next: boolean) {
  on = next
  try {
    localStorage.setItem(KEY, next ? 'on' : 'off')
  } catch {
    // See the note on `on`.
  }
}

/** Browsers stay silent until the first tap or key press on the page. */
export function allowSound() {
  const wake = () => {
    player ??= new AudioContext()
    void player.resume()
  }
  window.addEventListener('pointerdown', wake)
  window.addEventListener('keydown', wake)
  return () => {
    window.removeEventListener('pointerdown', wake)
    window.removeEventListener('keydown', wake)
  }
}

/** Three rising notes, twice, like a short ring tone. */
export function ring() {
  if (!on || !player || player.state !== 'running') return
  const notes = [659, 831, 988]
  for (let at = 0; at < 6; at += 1) {
    const start = player.currentTime + at * 0.14 + (at > 2 ? 0.3 : 0)
    const note = player.createOscillator()
    const volume = player.createGain()
    note.type = 'sine'
    note.frequency.value = notes[at % 3]
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(0.25, start + 0.02)
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
    note.connect(volume).connect(player.destination)
    note.start(start)
    note.stop(start + 0.5)
  }
}
