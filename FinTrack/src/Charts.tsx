import { useId, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import type { Summary } from '../shared/types'
import type { ManageProps } from './model'
import { date, money, monthLabel } from './ui'
import { period } from './navigation'
import { RgbGradient, RgbStroke } from './scene/RgbStroke'

type ChartProps = { summary: Summary; manage: ManageProps }

export function BalanceGraph({
  summary,
  manage,
  details = false,
  previewDay,
}: ChartProps & { details?: boolean; previewDay?: string }) {
  const { daily } = summary
  const fillId = useId()
  const [active, select] = useState<number>()
  const balances = daily.map((d) => d.balance)
  const high = Math.max(...balances),
    low = Math.min(...balances)
  const first = Number(daily[0]?.date.slice(-2))
  const days = Number(daily.at(-1)?.date.slice(-2)) - first
  const points = daily.map(({ date: day, balance }) => ({
    day,
    balance,
    x: days ? (100 * (Number(day.slice(-2)) - first)) / days : 50,
    y: high === low ? 50 : 8 + (84 * (high - balance)) / (high - low),
  }))
  const current = active === undefined ? points.find((p) => p.day === previewDay) : points[active]
  const open = (d: string) => manage.inspect({ from: d, to: d, accountId: manage.selectedAccount })
  if (manage.hidden) return <p className="empty">Saldos ocultos nas preferências de visibilidade.</p>
  if (!points.length) return <p className="empty">Nenhum saldo registrado neste período.</p>
  const step = Math.ceil(points.length / 7)
  // Abre espaço dentro do gráfico só quando os alvos de datas próximas se sobrepõem.
  const spacing = Math.min(
    ...points.slice(1).map((p, i) => (Math.abs(points[i].y - p.y) < 44 ? p.x - points[i].x : Infinity)),
  )
  const width = Math.ceil(4400 / spacing)
  const wide = width > 275
  const line = points.map((p) => p.x + ',' + p.y).join(' ')
  return (
    <>
      <div className="plot-window" data-wide={wide}>
        <div
          className="balance-plot"
          style={{ minWidth: wide ? width : undefined }}
          role="group"
          aria-label="Saldo ao fim de cada dia com movimentação"
          onMouseMove={(event) => {
            if ((event.target as Element).closest('.plot-point')) return
            const bounds = event.currentTarget.getBoundingClientRect()
            const x = 100 * (event.clientX - bounds.left) / bounds.width
            const nearest = points.reduce(
              (best, point, i) => (Math.abs(point.x - x) < Math.abs(points[best].x - x) ? i : best),
              0,
            )
            if (nearest !== active) select(nearest)
          }}
          onMouseLeave={() => select(undefined)}
        >
          <svg className="plot-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {[0, 25, 50, 75, 100].map((y) => (
              <path key={y} d={'M0 ' + y + 'H100'} vectorEffect="non-scaling-stroke" />
            ))}
            <defs>
              <RgbGradient id={fillId + '-line'} period={100} />
              <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".23" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {points.length > 1 && (
              <polygon
                className="plot-wash"
                points={'0,100 ' + line + ' 100,100'}
                fill={'url(#' + fillId + ')'}
                style={{ clipPath: 'inset(0 ' + (100 - (current?.x ?? 100)) + '% 0 0)' }}
              />
            )}
            <polyline
              className="balance-line"
              fill="none"
              stroke={`url(#${fillId}-line)`}
              vectorEffect="non-scaling-stroke"
              pathLength={1}
              points={line}
            />
          </svg>
          {current && (
            <span className="plot-guide" style={{ left: current.x + '%' }} aria-hidden="true" />
          )}
          {points.map((p, i) => (
            <button
              type="button"
              className="plot-point"
              key={p.day}
              style={{ left: p.x + '%', top: p.y + '%' }}
              aria-label={date(p.day) + ', saldo ' + money(p.balance) + ', abrir movimentações'}
              data-focus-key={'point-' + p.day}
              data-active={current ? current === p : i === points.length - 1}
              onFocus={() => select(i)}
              onBlur={() => select(undefined)}
              onMouseEnter={() => select(i)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') select(undefined)
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  const next = e.key === 'ArrowLeft'
                    ? e.currentTarget.previousElementSibling
                    : e.currentTarget.nextElementSibling
                  if (next instanceof HTMLButtonElement) next.focus()
                }
              }}
              onClick={() => open(p.day)}
            >
              <i />
            </button>
          ))}
          {points.map(
            (p, i) =>
              (i === points.length - 1 || (i % step === 0 && i + step < points.length)) && (
                <span
                  className="plot-label"
                  data-highlighted={current === p}
                  aria-hidden="true"
                  key={p.day}
                  style={{ left: p.x + '%' }}
                >
                  {p.day.slice(-2)}
                </span>
              ),
          )}
          {current && (
            <div
              className="plot-callout"
              data-right={current.x > 85}
              style={{ left: current.x + '%', top: current.y + '%' }}
              aria-hidden="true"
            >
              <svg viewBox="0 0 50 35" fill="none" className="pointer-ink">
                <RgbStroke period={50} tips={[[1, 34, 6], [49, 3, 7]]}>
                  <path d="M1 34Q6 2 49 3" />
                </RgbStroke>
              </svg>
              <span style={{ transform: 'translateX(-' + current.x + '%)' }}>
                {date(current.day)} · {money(current.balance)}
              </span>
            </div>
          )}
        </div>
      </div>
      {details && (
        <details className="data-table">
          <summary>Ver saldos em tabela</summary>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Saldo</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.day}>
                  <th>
                    <button className="link" data-focus-key={'point-' + p.day} onClick={() => open(p.day)}>
                      {date(p.day)}
                    </button>
                  </th>
                  <td>{money(p.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  )
}

export function Spending({ summary, manage }: ChartProps) {
  return (
    <section className="spending">
      <h2>Gastos por categoria</h2>
      {!summary.expense && <div className="empty">Nenhuma despesa no mês selecionado.</div>}
      {summary.spending.map(({ amount, categoryId }) => {
        const category = manage.categories.find((c) => c.id === categoryId)
        const ratio = amount / summary.expense
        return (
          <button
            type="button"
            data-focus-key={'category-' + categoryId}
            key={categoryId}
            className="share-row"
            onClick={() =>
              manage.inspect({
                ...period(manage.month),
                categoryId,
                type: 'EXPENSE',
                accountId: manage.selectedAccount,
              })
            }
          >
            <span className="verbatim">
              {category?.name}
              {category?.archived && ' (Arquivada)'}
            </span>
            <span className="meter">
              <i style={{ width: ratio * 100 + '%', backgroundColor: category?.color }} />
            </span>
            <span>{ratio.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })}</span>
            <strong>{manage.hidden ? '••••' : money(amount)}</strong>
            <ArrowUpRight />
          </button>
        )
      })}
    </section>
  )
}

export function MonthlyComparison({ summary, manage }: ChartProps) {
  const scale = Math.max(1, ...summary.monthly.flatMap((row) => [row.income, row.expense]))
  return (
    <section className="comparison">
      <h2>Receitas e despesas</h2>
      <div className="table-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Mês</th>
              <th>Receitas</th>
              <th>Despesas</th>
              <th>Resultado</th>
            </tr>
          </thead>
          <tbody>
            {[...summary.monthly].reverse().map((row) => (
              <tr key={row.month}>
                <th>
                  <button
                    className="link"
                    data-focus-key={'month-' + row.month}
                    onClick={() =>
                      manage.inspect({ ...period(row.month), accountId: manage.selectedAccount })
                    }
                  >
                    {monthLabel(row.month)}
                  </button>
                </th>
                {(['income', 'expense'] as const).map((kind) => (
                  <td key={kind}>
                    <button
                      className={'bar-data ' + kind}
                      onClick={() =>
                        manage.inspect({
                          ...period(row.month),
                          type: kind === 'income' ? 'INCOME' : 'EXPENSE',
                          accountId: manage.selectedAccount,
                        })
                      }
                      data-focus-key={kind + row.month}
                    >
                      {manage.hidden ? '••••' : money(row[kind])}
                      {!manage.hidden && (
                        <span className="meter">
                          <i style={{ width: (100 * row[kind]) / scale + '%' }} />
                        </span>
                      )}
                    </button>
                  </td>
                ))}
                <td>{manage.hidden ? '••••' : money(row.income - row.expense)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
