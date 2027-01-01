import { Copy, Download } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, ErrorBox, Notice, PageHeader } from '../components/ui.tsx'
import { install, useInstall } from '../lib/install.ts'

const steps = ['Open this page in Safari.', 'Tap Share.', 'Tap Add to Home Screen.', 'Tap Add.']

export default function Install() {
  const { offer, installed } = useInstall()
  const [copied, setCopied] = useState<boolean | null>(null)
  const address = window.location.origin

  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Install the app"
        subtitle="Open Elora Tracker from your home screen, like any other app"
        actions={
          offer &&
          !installed && (
            <Button
              icon={<Download aria-hidden className="size-5" />}
              onClick={() => void install(offer)}
              className="w-full sm:w-auto"
            >
              Install app
            </Button>
          )
        }
      />
      {installed && <Notice>Elora Tracker is installed on this device.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="text-xl font-extrabold tracking-tight">On iPhone and iPad</h2>
          <ol className="mt-4 space-y-3">
            {steps.map((step, index) => (
              <li key={step} className="flex items-center gap-3.5 font-semibold">
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-sm font-extrabold text-blue-700 dark:bg-blue-900 dark:text-blue-100"
                >
                  {index + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </Card>
        <div className="space-y-5">
          <Card>
            <h2 className="text-xl font-extrabold tracking-tight">On other devices</h2>
            <p className="mt-3">Open your browser's menu and choose Install app or Add to Home screen.</p>
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-blue-50 p-4 pl-5 dark:bg-blue-950">
            <p className="min-w-0 font-semibold break-all">{address}</p>
            <Button variant="secondary" icon={<Copy aria-hidden className="size-4.5" />} onClick={() => void copy()}>
              Copy link
            </Button>
          </div>
          {copied === true && <Notice>Link copied.</Notice>}
          {copied === false && (
            <ErrorBox>The link could not be copied. Press and hold it to copy it yourself.</ErrorBox>
          )}
        </div>
      </div>
    </>
  )
}
