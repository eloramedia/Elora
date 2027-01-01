import { device } from '../lib/install.ts'

const steps = {
  iphone: [
    'Open this page in Safari.',
    'Tap the Share button, a square with an arrow. If you only see three dots, tap those first, then Share.',
    'Scroll down and tap Add to Home Screen.',
    'Leave Open as Web App switched on, and tap Add.',
  ],
  android: [
    'Open this page in Chrome.',
    'Tap the three dots at the top right.',
    'Tap Add to Home screen or Install app.',
    'Tap Install.',
  ],
  computer: [
    'Open this page in Edge or Chrome.',
    'Press the three dots at the top right.',
    'In Edge, choose More tools, Apps, then Install this site as an app. In Chrome, choose Cast, save and share, then Install page as app.',
    'Press Install.',
  ],
}

/** How to install the app by hand, for the device in use or the one asked for. */
export default function InstallSteps({ on = device }: { on?: keyof typeof steps }) {
  return (
    <ol className="space-y-3">
      {steps[on].map((step, index) => (
        <li key={step} className="flex items-center gap-3.5">
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-medium text-blue-700 dark:bg-blue-900 dark:text-blue-100"
          >
            {index + 1}
          </span>
          <span className="min-w-0">{step}</span>
        </li>
      ))}
    </ol>
  )
}
