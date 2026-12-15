import { useCallback, useId, useState, type CSSProperties, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Download, SlidersHorizontal, Search, X } from 'lucide-react'
import type { Account, Category, Entry, Filter, HistoryResult } from '../shared/types'
import { api, request } from './api'
import type { ManageProps } from './model'
import { date, Loading, money, Retry, months } from './ui'
import { useResource } from './useResource'
import { BandArt, Saldo } from './Art'
import { RgbGradient } from './scene/RgbStroke'
import { readFilter, period, go, historyUrl } from './navigation'
import './ledger-motion.css'
export { period } from './navigation'

function params(filter: Filter) {
  return new URLSearchParams(Object.entries(filter).filter(([, value]) => value)).toString()
}

export function ExportButton({ filter, disabled }: { filter: Filter; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function download() {
    setError('')
    setBusy(true)
    try {
      const response = await request('/transactions/export?' + params(filter))
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = 'fintrack.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    } catch {
      setError('Falha na exportação. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="export">
      <button className="btn" onClick={download} disabled={disabled || busy}>
        <Download size={17} />
        {busy ? 'Gerando…' : 'Exportar CSV'}
      </button>
      {error && (
        <div className="field-error" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

const display = (entity?: Account | Category) =>
  entity ? entity.name + (entity.archived ? ' (Arquivada)' : '') : '—'

// A luz se desloca só na linha apontada, sem atualizar o estado da lista.
function followRow(event: PointerEvent<HTMLButtonElement>) {
  if (event.pointerType === 'touch' || document.documentElement.dataset.motion !== 'on') return
  const row = event.currentTarget
  const x = event.clientX - row.getBoundingClientRect().left
  row.style.setProperty('--row-light', x + 'px')
}

export function Entries({
  items,
  manage,
  statement,
  compact = false,
  previewDay,
  filtered = false,
}: {
  items: Entry[]
  manage: ManageProps
  statement?: string
  compact?: boolean
  previewDay?: (day?: string) => void
  filtered?: boolean
}) {
  const ink = useId()
  return (
    <div className={'entries' + (compact ? ' recent' : '')} data-filtered={filtered}>
      {/* Os valores compartilham o mesmo gradiente, inclusive ao filtrar ou paginar. */}
      <svg className="entry-gradients" aria-hidden="true">
        <defs>
          <RgbGradient id={ink} period={160} />
        </defs>
      </svg>
      {!compact && (
        <div className="entry entry-head eyebrow">
          <span>Data</span>
          <span>Descrição</span>
          <span>Categoria</span>
          <span>Valor</span>
        </div>
      )}
      {items.map((item, index) => {
        const transfer = item.type === 'TRANSFER'
        const incoming = transfer && !!statement && statement === item.destinationId
        const direction = statement && transfer ? (incoming ? 'Entrada' : 'Saída') : ''
        const sign = transfer && !statement ? '' : item.type === 'INCOME' || incoming ? '+ ' : '− '
        const category = manage.categories.find((c) => c.id === item.categoryId)
        const shortDate =
          item.date.slice(8) +
          ' ' +
          months[Number(item.date.slice(5, 7)) - 1].slice(0, 3).toLowerCase() +
          (manage.month.slice(0, 4) !== item.date.slice(0, 4) ? ' ' + item.date.slice(0, 4) : '')
        return (
          <button
            type="button"
            key={item.id}
            className={'entry entry-row ' + item.type.toLowerCase()}
            data-focus-key={'row-' + item.id}
            style={{ '--row-delay': Math.min(8, index) * 34 + 'ms' } as CSSProperties}
            onPointerMove={followRow}
            onPointerEnter={(event) => {
              if (event.pointerType !== 'touch') previewDay?.(item.date)
            }}
            onPointerLeave={(event) => {
              event.currentTarget.style.removeProperty('--row-light')
              if (!event.currentTarget.matches(':focus-visible')) previewDay?.()
            }}
            onFocus={() => previewDay?.(item.date)}
            onBlur={() => previewDay?.()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') previewDay?.()
            }}
            onClick={() => manage.open({ kind: 'transaction', item })}
          >
            {!compact && (
              <time dateTime={item.date} title={date(item.date)}>
                {shortDate}
              </time>
            )}
            <span className="entry-name">{item.description || 'Transferência'}</span>
            {!compact && (
              <span className="entry-cat">
                {transfer ? 'Transferência' + (direction ? ' · ' + direction : '') : display(category)}
              </span>
            )}
            <span className="amount">
              {manage.hidden ? '••••••' : sign + money(item.amount)}
              <svg className="amount-ink" viewBox="0 0 160 12" preserveAspectRatio="none" aria-hidden="true">
                <path stroke={`url(#${ink})`} pathLength="1" d="M9 10Q-10 8 28 5C62 2 114 0 157 6" />
              </svg>
            </span>
            {!compact && <ChevronRight />}
          </button>
        )
      })}
    </div>
  )
}

export function History({
  manage,
  url,
  balance,
  toggle,
}: {
  manage: ManageProps
  url: URL
  balance: number
  toggle: () => void
}) {
  const { month } = manage
  const filter = readFilter(month, url.searchParams)
  const query = params(filter)
  const mainPeriod = period(month)
  const changed = !!(
    filter.accountId ||
    filter.categoryId ||
    filter.type ||
    filter.from !== mainPeriod.from ||
    filter.to !== mainPeriod.to
  )
  const [open, expand] = useState(() => Boolean(history.state?.filtersOpen))
  function setOpen(value: boolean) {
    expand(value)
    history.replaceState({ ...history.state, filtersOpen: value }, '')
  }
  const page = Math.max(1, Math.floor(Number(url.searchParams.get('pagina')) || 1))
  const invalid = !!(filter.from && filter.to && filter.from > filter.to)
  const load = useCallback(
    () => api<HistoryResult>('/transactions?page=' + page + '&' + query),
    [page, query],
  )
  const { data, error, retry } = useResource(load, page + '?' + query)
  const pages = Math.ceil((data?.total || 0) / 10)
  const selected = manage.accounts.find((a) => a.id === filter.accountId)
  const category = manage.categories.find((c) => c.id === filter.categoryId)
  function update(patch: Filter) {
    go(historyUrl(month, { ...filter, ...patch }), { replace: true, instant: true })
  }
  function paginate(n: number) {
    go(historyUrl(month, filter, n))
  }
  return (
    <>
      <section className="balance-band compact-band">
        <Saldo amount={balance} hidden={manage.hidden} toggle={toggle} />
        <BandArt compact />
      </section>
      <section className="history-list" aria-label="Histórico">
        <div className="filter-top">
          <label className="search">
            <Search />
            <input
              aria-label="Buscar descrição"
              type="search"
              placeholder="Buscar movimentação"
              maxLength={160}
              value={filter.search || ''}
              onChange={(e) => update({ search: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="filters-toggle"
            aria-expanded={open}
            aria-controls="criteria"
            onClick={() => setOpen(!open)}
          >
            <SlidersHorizontal /> Filtros
          </button>
          <ExportButton filter={filter} disabled={invalid || !data?.total} />
        </div>
        <div
          id="criteria"
          hidden={!open}
          className="filter-grid"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false)
              document.querySelector<HTMLButtonElement>('.filters-toggle')?.focus()
            }
          }}
        >
          <label className="field">
            De
            <input type="date" value={filter.from || ''} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label className="field">
            Até
            <input type="date" value={filter.to || ''} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label className="field">
            Conta
            <select
              className="verbatim"
              value={filter.accountId || ''}
              onChange={(e) => update({ accountId: e.target.value })}
            >
              <option value="">Todas</option>
              {manage.accounts.map((a) => (
                <option value={a.id} key={a.id}>
                  {display(a)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Categoria
            <select
              className="verbatim"
              value={filter.categoryId || ''}
              onChange={(e) => update({ categoryId: e.target.value })}
            >
              <option value="">Todas</option>
              {manage.categories.map((c) => (
                <option value={c.id} key={c.id}>
                  {display(c)} · {c.type === 'INCOME' ? 'Receita' : 'Despesa'}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Tipo
            <select
              value={filter.type || ''}
              onChange={(e) => update({ type: e.target.value as Filter['type'] })}
            >
              <option value="">Todos</option>
              <option value="INCOME">Receita</option>
              <option value="EXPENSE">Despesa</option>
              <option value="TRANSFER">Transferência</option>
            </select>
          </label>
          <button className="link" onClick={() => update({ from: undefined, to: undefined })}>
            Todo o período
          </button>
        </div>
        {(open || changed || filter.search) && (
          <div className="filter-status">
            <span className="selected-filter">
              {[
                selected ? 'Extrato · ' + display(selected) : '',
                category ? display(category) : '',
                filter.type
                  ? { INCOME: 'Receitas', EXPENSE: 'Despesas', TRANSFER: 'Transferências' }[filter.type]
                  : '',
                filter.from !== mainPeriod.from || filter.to !== mainPeriod.to
                  ? (filter.from ? date(filter.from) : 'Início') +
                    ' – ' +
                    (filter.to ? date(filter.to) : 'Hoje')
                  : '',
              ]
                .filter(Boolean)
                .join(' / ')}
            </span>
            <button
              className="link"
              onClick={() => go(historyUrl(month, mainPeriod), { replace: true, instant: true })}
            >
              <X size={17} />
              Limpar filtros
            </button>
          </div>
        )}
        {invalid ? (
          <p role="alert" className="error">
            A data final precisa ser igual ou posterior à inicial.
          </p>
        ) : error ? (
          <Retry message={error} retry={retry} />
        ) : !data ? (
          <Loading />
        ) : (
          <>
            {data.total ? (
              <Entries items={data.items} manage={manage} statement={selected?.id} filtered={!!filter.search} />
            ) : (
              <div className="empty">Nenhuma movimentação para estes filtros.</div>
            )}
            <div className="ledger-footer">
              <span role="status">
                {data.total} {data.total === 1 ? 'registro' : 'registros'}
              </span>
              {!manage.hidden && (
                <span>
                  Receitas <b>{money(data.income)}</b> · Despesas <b>{money(data.expense)}</b>
                </span>
              )}
              {(pages > 1 || page > 1) && (
                <div className="pagination">
                  <button
                    className="icon-btn"
                    aria-label="Página anterior"
                    disabled={page <= 1}
                    onClick={() => paginate(Math.min(page - 1, pages || 1))}
                  >
                    <ChevronLeft />
                  </button>
                  Página {page} de {pages || 1}
                  <button
                    className="icon-btn"
                    aria-label="Próxima página"
                    disabled={page >= pages}
                    onClick={() => paginate(page + 1)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </>
  )
}
