// Turns a report into an A4 PDF. The weekly email uses this on Supabase's server too,
// so the fonts and the logo are handed in rather than loaded here.
import { jsPDF } from 'jspdf'
import { autoTable, type UserOptions } from 'jspdf-autotable'
import { madeOn, staysOnOneLine, type Report, type ReportTable } from './reportData.ts'

/** Files as base64, without a "data:" start. */
export interface PdfFiles {
  regular: string
  bold: string
  /** A square JPG. */
  logo: string
}

const FONT = 'Report'
const MARGIN = 14
const WIDTH = 210
const HEIGHT = 297
const INNER = WIDTH - MARGIN * 2
const BOTTOM = HEIGHT - 18
const SHORT_TABLE = 12

const navy = '#0b1b42'
const muted = '#55638a'
const red = '#d9121a'
const blue = '#1743b8'
const line = '#e1e8f7'
const pale = '#e3ebff'
const field = '#f1f4fc'
const tones = { good: '#047857', bad: '#b30d14' }

// Hausa letters that the report font does not have.
const swaps: Record<string, string> = { ɓ: 'b', Ɓ: 'B', ɗ: 'd', Ɗ: 'D', ƙ: 'k', Ƙ: 'K', ƴ: 'y', Ƴ: 'Y' }

/** Keeps text to what the font can draw. Anything else would print as an empty box. */
function printable(doc: jsPDF): (text: string) => string {
  const font = doc.setFont(FONT, 'normal').getFont() as unknown as {
    metadata: { cmap: { unicode: { codeMap: object } } }
  }
  const known = font.metadata.cmap.unicode.codeMap
  const has = (letter: string) => letter === '\n' || letter.codePointAt(0)! in known
  return (text) =>
    [...text.normalize('NFC')]
      .map((letter) => {
        if (has(letter)) return letter
        const parts = [...letter.normalize('NFD')]
        return parts.length > 1 && parts.every(has) ? parts.join('') : (swaps[letter] ?? '')
      })
      .join('')
}

function tableOptions(table: ReportTable, safe: (text: string) => string): UserOptions {
  const plain = (cell: ReportTable['rows'][number][number]) => (typeof cell === 'string' ? cell : cell.text)
  return {
    head: [table.columns.map((column) => column.header)],
    body: table.rows.map((row) => row.map((cell) => safe(plain(cell)))),
    foot: table.total ? [table.total.map(safe)] : undefined,
    showFoot: 'lastPage',
    margin: { left: MARGIN, right: MARGIN, top: MARGIN + 4, bottom: HEIGHT - BOTTOM },
    rowPageBreak: 'avoid',
    theme: 'plain',
    styles: {
      font: FONT,
      fontSize: 8.5,
      textColor: navy,
      cellPadding: { vertical: 1.8, horizontal: 2.2 },
      lineColor: line,
      overflow: 'linebreak',
    },
    headStyles: { fillColor: pale, fontStyle: 'bold' },
    bodyStyles: { lineWidth: { bottom: 0.2 } },
    footStyles: { fontStyle: 'bold', lineWidth: { top: 0.5 }, lineColor: navy },
    // Amounts and dates stay on one line.
    columnStyles: Object.fromEntries(
      table.columns.flatMap((column, index) =>
        staysOnOneLine(column) ? [[index, { cellWidth: 'wrap' as const }]] : [],
      ),
    ),
    didParseCell: ({ cell, column, row, section }) => {
      if (table.columns[column.index]?.right) cell.styles.halign = 'right'
      const source = section === 'body' ? table.rows[row.index][column.index] : ''
      if (typeof source !== 'string') {
        cell.styles.textColor = tones[source.tone]
        cell.styles.fontStyle = 'bold'
      }
    },
  }
}

export function makePdf(report: Report, files: PdfFiles): jsPDF {
  const start = () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })
    doc.addFileToVFS('regular.ttf', files.regular)
    doc.addFont('regular.ttf', FONT, 'normal')
    doc.addFileToVFS('bold.ttf', files.bold)
    doc.addFont('bold.ttf', FONT, 'bold')
    doc.setFont(FONT, 'normal')
    return doc
  }
  const doc = start()
  const ruler = start()
  const safe = printable(doc)
  const write = (text: string, x: number, y: number, size: number, color: string, bold = false, right = false) => {
    doc.setFont(FONT, bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(color)
    doc.text(text, x, y, { align: right ? 'right' : 'left' })
  }
  doc.setProperties({ title: report.title, creator: 'Elora Media Tracker' })

  // The top: bar, logo and name
  doc.setFillColor(red)
  doc.rect(0, 0, WIDTH, 2.5, 'F')
  doc.addImage(files.logo, 'JPEG', MARGIN, 10, 18, 18)
  write('ELORA', MARGIN + 22, 20.5, 12, blue, true)
  const eloraWidth = doc.getTextWidth('ELORA ')
  write('MEDIA', MARGIN + 22 + eloraWidth, 20.5, 12, red, true)
  write(safe(madeOn(report)), WIDTH - MARGIN, 20, 8.5, muted, false, true)

  // Title and period
  doc.setFont(FONT, 'bold')
  doc.setFontSize(20)
  const title: string[] = doc.splitTextToSize(safe(report.title), INNER)
  let y = 40
  for (const part of title) {
    write(part, MARGIN, y, 20, navy, true)
    y += 8.5
  }
  doc.setFont(FONT, 'normal')
  doc.setFontSize(9.5)
  for (const part of doc.splitTextToSize(safe(report.period), INNER) as string[]) {
    write(part, MARGIN, y - 1.5, 9.5, muted)
    y += 5
  }

  // Number boxes in one row. A long number shrinks to fit.
  const gap = 3
  const boxes = Math.max(report.boxes.length, 4)
  const boxWidth = (INNER - gap * (boxes - 1)) / boxes
  y += 2
  report.boxes.forEach(({ label, value }, index) => {
    const x = MARGIN + index * (boxWidth + gap)
    doc.setFillColor(field)
    doc.roundedRect(x, y, boxWidth, 16, 2.5, 2.5, 'F')
    write(label, x + 3.5, y + 5.8, 7.5, muted)
    doc.setFont(FONT, 'bold')
    doc.setFontSize(12)
    const fit = Math.min(12, (12 * (boxWidth - 7)) / doc.getTextWidth(value))
    write(value, x + 3.5, y + 12, fit, navy, true)
  })
  y += 24

  if (report.notes?.trim()) {
    doc.setFont(FONT, 'normal')
    doc.setFontSize(9.5)
    for (const part of doc.splitTextToSize(safe(report.notes.trim()), INNER) as string[]) {
      if (y > BOTTOM) {
        doc.addPage()
        y = MARGIN + 6
      }
      write(part, MARGIN, y, 9.5, navy)
      y += 5
    }
    y += 4
  }

  const endOf = (target: jsPDF) => (target as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
  for (const table of report.tables) {
    const options = tableOptions(table, safe)
    // A short table stays whole. A long one starts only where its heading and a few rows fit.
    let needed = 40
    if (table.rows.length === 0) needed = 14
    else if (table.rows.length <= SHORT_TABLE) {
      ruler.addPage()
      autoTable(ruler, { ...options, startY: 20 })
      needed = Math.min(endOf(ruler) - 20 + 8, BOTTOM - MARGIN)
    }
    if (y + needed > BOTTOM) {
      doc.addPage()
      y = MARGIN + 6
    }
    write(table.title, MARGIN, y, 11, navy, true)
    if (table.rows.length === 0) {
      write(table.empty, MARGIN, y + 6, 8.5, muted)
      y += 16
      continue
    }
    autoTable(doc, { ...options, startY: y + 3 })
    y = endOf(doc) + 5
    if (table.note) {
      if (y > BOTTOM) {
        doc.addPage()
        y = MARGIN + 6
      }
      write(table.note, MARGIN, y, 7.5, muted)
      y += 4
    }
    y += 6
  }

  const pages = doc.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setDrawColor(line)
    doc.setLineWidth(0.2)
    doc.line(MARGIN, HEIGHT - 13, WIDTH - MARGIN, HEIGHT - 13)
    write('Elora Media', MARGIN, HEIGHT - 8, 8, muted)
    write(`Page ${page} of ${pages}`, WIDTH - MARGIN, HEIGHT - 8, 8, muted, false, true)
  }
  return doc
}

/** "Elora - Title.pdf", without the characters Windows does not allow. */
export function pdfName(report: Report): string {
  // oxlint-disable-next-line no-control-regex
  const title = (report.fileName ?? report.title).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').trim()
  return `Elora - ${title || 'Report'}.pdf`
}
