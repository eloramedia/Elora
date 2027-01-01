import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import ReportCharts from './ReportCharts.tsx'
import { madeOn, staysOnOneLine, type Cell, type Report, type ReportTable } from '../lib/reportData.ts'

const tones = { good: 'font-bold text-emerald-700', bad: 'font-bold text-brand-700' }

const look = (column: ReportTable['columns'][number]) =>
  `${column.right ? 'text-right tabular-nums' : ''} ${staysOnOneLine(column) ? 'whitespace-nowrap' : ''}`

function Value({ cell }: { cell: Cell }) {
  return typeof cell === 'string' ? cell : <span className={tones[cell.tone]}>{cell.text}</span>
}

/** A report as white paper, in light colours even when the app is dark. */
export function ReportPaper({ report, withTables = true }: { report: Report; withTables?: boolean }) {
  return (
    <article className="report-paper @container border-t-4 border-brand-600 bg-white text-navy">
      <div className="space-y-5 p-5 @lg:p-8 print:p-0 print:pt-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-3">
            <img src="/logo.jpg" alt="" width="56" height="56" className="size-12 rounded-full" />
            <span className="text-sm font-extrabold tracking-wide text-blue-700">
              ELORA <span className="text-brand-600">MEDIA</span>
            </span>
          </span>
          <span className="text-xs text-muted">{madeOn(report)}</span>
        </header>
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight break-words">{report.title}</h2>
          <p className="mt-1 text-sm text-muted">{report.period}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 @lg:grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))]">
          {report.boxes.map(({ label, value }) => (
            <div key={label} className="@container min-w-0 rounded-xl bg-blue-50 p-3">
              <dt className="text-xs text-muted">{label}</dt>
              <dd
                style={{ fontSize: `min(1.0625rem, ${(155 / Math.max(value.length, 1)).toFixed(2)}cqw)` }}
                className="mt-0.5 font-extrabold whitespace-nowrap tabular-nums"
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        {report.notes?.trim() && <p className="text-sm break-words whitespace-pre-wrap">{report.notes.trim()}</p>}
        <ReportCharts charts={report.charts} points={report.points} paper />
        {withTables &&
          report.tables.map((table) => (
            <section key={table.title} className={table.rows.length <= 12 ? 'break-inside-avoid' : undefined}>
              <h3 className="mb-2 break-after-avoid text-base font-extrabold">{table.title}</h3>
              {table.rows.length === 0 ? (
                <p className="text-sm text-muted">{table.empty}</p>
              ) : (
                <div className="overflow-x-auto print:overflow-visible">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-blue-100">
                        {table.columns.map((column) => (
                          <th key={column.header} scope="col" className={`p-2 ${column.right ? 'text-right' : ''}`}>
                            {column.header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((row, index) => (
                        // Rows have no names of their own, and a report never changes their order.
                        // oxlint-disable-next-line react/no-array-index-key
                        <tr key={index} className="break-inside-avoid border-b border-blue-100">
                          {row.map((cell, at) => (
                            <td key={table.columns[at].header} className={`p-2 ${look(table.columns[at])}`}>
                              <Value cell={cell} />
                            </td>
                          ))}
                        </tr>
                      ))}
                      {/* In the body, because browsers repeat a table foot on every printed page. */}
                      {table.total && (
                        <tr className="break-inside-avoid border-t-2 border-navy font-extrabold">
                          {table.total.map((cell, at) => (
                            <td key={table.columns[at].header} className={`p-2 ${look(table.columns[at])}`}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
              {table.note && table.rows.length > 0 && <p className="mt-2 text-xs text-muted">{table.note}</p>}
            </section>
          ))}
      </div>
    </article>
  )
}

/** What goes on paper when a page is printed. The rest of the screen is left out. */
export function PrintedReport({ report }: { report: Report }) {
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    // Long tables are built only when someone really prints.
    const prepare = () => flushSync(() => setPrinting(true))
    window.addEventListener('beforeprint', prepare)
    return () => window.removeEventListener('beforeprint', prepare)
  }, [])

  return (
    <div aria-hidden className="hidden print:block">
      <ReportPaper report={report} withTables={printing} />
    </div>
  )
}
