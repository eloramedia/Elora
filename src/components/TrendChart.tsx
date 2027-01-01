import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface TrendMonth {
  /** Short, such as "Jan". */
  label: string
  /** In full, such as "January 2027". */
  month: string
  income: number
  spending: number
}

interface Props {
  months: TrendMonth[]
  /** Members only see their own spending, so income is left out for them. */
  withIncome: boolean
  symbol: string
  money: (amount: number) => string
}

/** ₦250k and ₦1.2m, to keep the axis narrow. */
function short(amount: number, symbol: string): string {
  const trim = (value: number) => String(Math.round(value * 10) / 10)
  if (amount >= 1_000_000) return `${symbol}${trim(amount / 1_000_000)}m`
  if (amount >= 1000) return `${symbol}${trim(amount / 1000)}k`
  return `${symbol}${trim(amount)}`
}

const series = [
  { key: 'income', name: 'Income', color: 'var(--chart-income)' },
  { key: 'spending', name: 'Spending', color: 'var(--chart-spending)' },
] as const

export default function TrendChart({ months, withIncome, symbol, money }: Props) {
  const lines = series.filter((line) => withIncome || line.key === 'spending')
  const last = months[months.length - 1]
  return (
    <div>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {lines.map((line) => (
          <li key={line.key} className="flex items-center gap-2 font-semibold">
            <span aria-hidden style={{ background: line.color }} className="h-1 w-4.5 rounded-full" />
            <span className="text-muted dark:text-blue-200">
              {line.name}, {last.label}
            </span>
            <span className="font-extrabold tabular-nums">{money(last[line.key])}</span>
          </li>
        ))}
      </ul>
      <div aria-hidden className="h-60 [&_svg]:outline-none">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={months} margin={{ top: 8, right: 14, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis
              dataKey="label"
              axisLine={false}
              tickLine={false}
              tickMargin={10}
              padding={{ left: 14, right: 6 }}
              tick={{ fill: 'var(--chart-text)', fontSize: 12 }}
            />
            <YAxis
              width={56}
              axisLine={false}
              tickLine={false}
              tickFormatter={(amount: number) => short(amount, symbol)}
              tick={{ fill: 'var(--chart-text)', fontSize: 12 }}
            />
            <Tooltip
              cursor={{ stroke: 'var(--chart-text)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const month = payload?.[0]?.payload as TrendMonth | undefined
                if (!active || !month) return null
                return (
                  <div className="rounded-2xl border border-blue-200 bg-white px-4 py-3 text-sm shadow-soft dark:border-blue-800 dark:bg-blue-950">
                    <p className="mb-1.5 font-bold">{month.month}</p>
                    {lines.map((line) => (
                      <p key={line.key} className="flex items-center gap-2">
                        <span style={{ background: line.color }} className="h-1 w-3 rounded-full" />
                        <strong className="tabular-nums">{money(month[line.key])}</strong>
                        <span className="text-muted dark:text-blue-200">{line.name}</span>
                      </p>
                    ))}
                  </div>
                )
              }}
            />
            {lines.map((line) => (
              <Line
                key={line.key}
                dataKey={line.key}
                name={line.name}
                stroke={line.color}
                strokeWidth={2}
                strokeLinecap="round"
                isAnimationActive={false}
                dot={{ r: 4, fill: line.color, stroke: 'var(--chart-surface)', strokeWidth: 2 }}
                activeDot={{ r: 6, fill: line.color, stroke: 'var(--chart-surface)', strokeWidth: 2 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* The same numbers for screen readers. */}
      <div className="sr-only">
        <table>
          <caption>Monthly trend, last 6 months</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              {lines.map((line) => (
                <th key={line.key} scope="col">
                  {line.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.month}>
                <th scope="row">{month.month}</th>
                {lines.map((line) => (
                  <td key={line.key}>{money(month[line.key])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
