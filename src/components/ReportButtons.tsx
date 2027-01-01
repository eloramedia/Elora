import { Download, FileSpreadsheet, Printer, Share2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { canShareFiles, PDF_FAILED, reportFile, saveFile } from '../lib/files.ts'
import type { Report } from '../lib/reportData.ts'
import { Button, ErrorBox, Notice } from './ui.tsx'

interface Props {
  report: Report
  disabled?: boolean
  onExport?: () => void
  /** Sends the finished PDF to another app, on devices that can. */
  share?: boolean
  children?: ReactNode
}

/** Download PDF, Print and, where they fit, Share and Export CSV. */
export default function ReportButtons({ report, disabled, onExport, share = false, children }: Props) {
  const [busy, setBusy] = useState<'pdf' | 'share' | null>(null)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [mayShare] = useState(() => share && canShareFiles())

  async function download() {
    setBusy('pdf')
    setMessage(null)
    try {
      const file = await reportFile(report)
      saveFile(file.name, file)
      setMessage({ ok: true, text: 'PDF downloaded.' })
    } catch {
      setMessage({ ok: false, text: PDF_FAILED })
    }
    setBusy(null)
  }

  async function send() {
    setBusy('share')
    setMessage(null)
    try {
      const file = await reportFile(report)
      try {
        await navigator.share({ files: [file], title: report.title })
      } catch (problem) {
        // Closing the share menu is not a failure.
        if ((problem as Error).name !== 'AbortError') {
          saveFile(file.name, file)
          setMessage({
            ok: true,
            text: 'Sharing did not open, so the PDF was downloaded. You can attach it to a message.',
          })
        }
      }
    } catch {
      setMessage({ ok: false, text: PDF_FAILED })
    }
    setBusy(null)
  }

  const size = 'size-5 shrink-0'
  const small = 'px-5! flex-1 sm:flex-none whitespace-nowrap'
  const off = disabled || busy !== null
  return (
    <div className="space-y-4 print:hidden">
      <div className="flex flex-wrap gap-2.5">
        <Button
          icon={<Download aria-hidden className={size} />}
          busy={busy === 'pdf'}
          disabled={off}
          onClick={download}
          className="w-full px-5! sm:w-auto"
        >
          Download PDF
        </Button>
        {mayShare && (
          <Button
            variant="soft"
            icon={<Share2 aria-hidden className={size} />}
            busy={busy === 'share'}
            disabled={off}
            onClick={send}
            className={small}
          >
            Share
          </Button>
        )}
        <Button
          variant="secondary"
          icon={<Printer aria-hidden className={size} />}
          disabled={off}
          onClick={() => window.print()}
          className={small}
        >
          Print
        </Button>
        {onExport && (
          <Button
            variant="secondary"
            icon={<FileSpreadsheet aria-hidden className={size} />}
            disabled={off}
            onClick={onExport}
            className={small}
          >
            Export CSV
          </Button>
        )}
        {children}
      </div>
      {message && (message.ok ? <Notice>{message.text}</Notice> : <ErrorBox>{message.text}</ErrorBox>)}
    </div>
  )
}
