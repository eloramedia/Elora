import { Copy, Download } from 'lucide-react'
import { useState } from 'react'
import InstallSteps from '../components/InstallSteps.tsx'
import { Button, Card, ErrorBox, Notice, PageHeader } from '../components/ui.tsx'
import { device, install, useInstall } from '../lib/install.ts'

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
          <h2 className="text-xl font-bold tracking-tight">On iPhone and iPad</h2>
          <div className="mt-4">
            <InstallSteps on="iphone" />
          </div>
        </Card>
        <div className="space-y-5">
          <Card>
            <h2 className="text-xl font-bold tracking-tight">
              {device === 'computer' ? 'On this computer' : 'On Android'}
            </h2>
            <div className="mt-4">
              <InstallSteps on={device === 'computer' ? 'computer' : 'android'} />
            </div>
          </Card>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-blue-50 p-4 pl-5 dark:bg-blue-950">
            <p className="min-w-0 font-medium break-all">{address}</p>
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
