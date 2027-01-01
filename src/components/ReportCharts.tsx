import { useState } from 'react'
import { colorOf, highest, inFull, labelled, sizeOf, worthDrawing, type Chart } from '../lib/reportCharts.ts'

const colors = { spending: 'var(--chart-spending)', income: 'var(--chart-income)' }

function Bars({ chart }: { chart: Chart }) {
  const top = sizeOf(highest(chart))
  return (
    <ul className="space-y-3">
      {chart.bars.map((bar, index) => (
        // Two events can share a name, and a chart never changes its order.
        // oxlint-disable-next-line react/no-array-index-key
        <li key={index}>
          <p className="flex justify-between gap-3 text-sm font-semibold">
            <span className="min-w-0 break-words">{bar.label}</span>
            <span className="shrink-0 font-bold tabular-nums">{bar.text}</span>
          </p>
          <div aria-hidden className="mt-1 h-2 rounded-full bg-(--chart-grid)">
            <div
              className="h-2 min-w-1 rounded-full"
              style={{ width: `${(sizeOf(bar) / top) * 100}%`, background: colors[colorOf(chart, bar)] }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

function Columns({ chart }: { chart: Chart }) {
  const [chosen, setChosen] = useState<number | null>(null)
  const top = highest(chart)
  const shown = chosen === null ? top : chart.bars[chosen]
  const labels = labelled(chart)
  const scale = sizeOf(top)
  return (
    <div>
      {chart.names && (
        <ul className="mb-2 flex flex-wrap gap-x-5 text-sm font-semibold">
          {chart.names.map((name, index) => (
            <li key={name} className="flex items-center gap-2">
              <span
                aria-hidden
                style={{ background: index ? colors.spending : colors.income }}
                className="size-3 rounded-sm"
              />
              {name}
            </li>
          ))}
        </ul>
      )}
      <p className="mb-3 text-sm text-(--chart-text)">
        {chosen === null && 'Highest: '}
        {shown.label}, <strong className="font-bold text-(--chart-ink) tabular-nums">{inFull(chart, shown)}</strong>
      </p>
      <div aria-hidden onPointerLeave={() => setChosen(null)}>
        <div className="flex h-40 items-stretch border-b border-(--chart-text)">
          {chart.bars.map((bar, index) => (
            // The whole height answers to the mouse or finger, not only the column.
            <div
              key={bar.label}
              onPointerEnter={() => setChosen(index)}
              onPointerDown={() => setChosen(index)}
              className="flex min-w-0 flex-1 items-end justify-center px-px hover:bg-(--chart-grid)"
            >
              {[
                { amount: bar.amount, color: colors[chart.color] },
                ...(bar.other ? [{ amount: bar.other.amount, color: colors.spending }] : []),
              ].map((column) => (
                <div
                  key={column.color}
                  className={`w-full max-w-8 rounded-t-sm ${column.amount > 0 ? 'min-h-0.5' : ''}`}
                  style={{ height: `${(column.amount / scale) * 100}%`, background: column.color }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex text-xs text-(--chart-text)">
          {labels.map(({ at, label }, index) => (
            <span
              key={label}
              style={{ flexGrow: (labels[index + 1]?.at ?? chart.bars.length) - at }}
              className="w-0 whitespace-nowrap"
            >
              {label}
            </span>
          ))}
        </div>
      </div>
      {/* The same numbers for screen readers. */}
      <ul className="sr-only">
        {chart.bars
          .filter((bar) => sizeOf(bar) > 0)
          .map((bar) => (
            <li key={bar.label}>
              {bar.label}: {inFull(chart, bar)}
            </li>
          ))}
      </ul>
    </div>
  )
}

interface Props {
  charts?: Chart[]
  /** What the numbers say, in short sentences. */
  points?: string[]
  /** On the white report paper, where everything is smaller. */
  paper?: boolean
}

/** The key points and charts of a report. Shows nothing when there is nothing to tell. */
export default function ReportCharts({ charts = [], points = [], paper = false }: Props) {
  const drawn = worthDrawing(charts)
  const Title = paper ? 'h3' : 'h2'
  const box = `min-w-0 break-inside-avoid rounded-3xl border border-(--chart-grid) ${paper ? 'p-4' : 'p-5'}`
  const title = paper ? 'mb-3 text-base font-extrabold' : 'mb-4 text-xl font-extrabold tracking-tight'
  return (
    <>
      {points.length > 0 && (
        <section className={`${box} ${paper ? '' : 'bg-blue-50 dark:bg-blue-950'}`}>
          <Title className={title}>Analysis</Title>
          <ul className={`list-disc space-y-1.5 pl-5 ${paper ? 'text-sm' : ''}`}>
            {points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        </section>
      )}
      {drawn.length > 0 && (
        <div className={`grid gap-4 ${paper ? '@lg:grid-cols-2 print:grid-cols-2' : 'lg:grid-cols-2'}`}>
          {drawn.map((chart) => (
            <section key={chart.title} className={box}>
              <Title className={title}>{chart.title}</Title>
              {chart.shape === 'bars' ? <Bars chart={chart} /> : <Columns chart={chart} />}
              {chart.note && <p className="mt-3 text-sm text-(--chart-text)">{chart.note}</p>}
            </section>
          ))}
        </div>
      )}
    </>
  )
}
