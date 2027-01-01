import { Download, X } from 'lucide-react'
import { useState } from 'react'
import { closeInstallBar, install, useInstall } from '../lib/install.ts'
import InstallSteps from './InstallSteps.tsx'
import { Button, IconButton, Modal } from './ui.tsx'

/** Offers the app to anyone who opened the link in a browser. Gone once it is installed or closed. */
export default function InstallBar() {
  const { offer, hidden } = useInstall()
  const [showing, setShowing] = useState(false)
  if (hidden) return null
  return (
    <>
      <aside
        aria-label="Install the app"
        className="print:hidden flex items-center gap-3 rounded-3xl bg-white p-3 shadow-soft ring-1 ring-blue-200 ring-inset dark:bg-navy-dark dark:ring-blue-800"
      >
        <img src="/icon-192.png" alt="" width="44" height="44" className="size-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Install the app</p>
          <p className="text-sm text-muted dark:text-blue-200">One tap to open it</p>
        </div>
        <Button
          icon={<Download aria-hidden className="max-[400px]:hidden" />}
          onClick={() => (offer ? void install(offer) : setShowing(true))}
        >
          Install
        </Button>
        <IconButton label="Close" plain onClick={closeInstallBar} className="-ml-1">
          <X aria-hidden className="size-5" />
        </IconButton>
      </aside>
      {showing && (
        <Modal
          title="Install the app"
          onClose={() => setShowing(false)}
          footer={(close) => (
            <Button variant="secondary" onClick={close} className="flex-1">
              Done
            </Button>
          )}
        >
          <InstallSteps />
        </Modal>
      )}
    </>
  )
}
