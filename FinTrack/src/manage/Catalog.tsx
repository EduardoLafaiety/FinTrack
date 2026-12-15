import { useState } from 'react'
import { Archive, ArchiveRestore, ArrowUpRight, Pencil, Plus } from 'lucide-react'
import type { Account, Category, Flow } from '../../shared/types'
import type { ManageProps } from '../model'
import { period } from '../navigation'
import { CategoryIcon } from '../ui'
import { Contours } from '../Art'
import { accountTypes } from './labels'
import { CardFan, Ink, Mint, metalInteraction } from './Metal'
import { visibleAmount } from './display'

function CatalogActions({
  item,
  edit,
  toggle,
}: {
  item: Account | Category
  edit: () => void
  toggle: () => void
}) {
  const Icon = item.archived ? ArchiveRestore : Archive
  const label = item.archived ? 'Restaurar' : 'Arquivar'
  return (
    <div className="manage-actions">
      <button
        type="button"
        className="icon-btn"
        aria-label={'Editar ' + item.name}
        title="Editar"
        onClick={edit}
      >
        <Pencil size={19} aria-hidden />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={label + ' ' + item.name}
        title={label}
        onClick={toggle}
      >
        <Icon size={20} aria-hidden />
      </button>
    </div>
  )
}

// Faz parte do estado desta visita. Ao voltar do histórico, reaparece o mesmo objeto.
function useSelection(initial?: string) {
  const [id, setId] = useState<string | undefined>(() => history.state?.catalogId ?? initial)
  function select(next: string) {
    if (next === id) return
    setId(next)
    history.replaceState({ ...history.state, catalogId: next }, '')
  }
  return [id, select] as const
}

export function Accounts({ accounts, open, openHistory, selectedAccount, hidden }: ManageProps) {
  const ordered = [...accounts].sort((a, b) => Number(a.archived) - Number(b.archived))
  const [id, select] = useSelection(selectedAccount)
  const selected = ordered.find((item) => item.id === id) ?? ordered[0]
  const active = accounts.filter((a) => !a.archived).length
  const total = visibleAmount(
    accounts.reduce((sum, item) => sum + item.balance, 0),
    hidden,
  )
  return (
    <section className="panel manage-list account-list">
      <div className="manage-hero" ref={metalInteraction}>
        <Contours />
        <div>
          <div className="manage-label">Saldo consolidado</div>
          <strong className={'manage-total' + (total.length > 14 ? ' is-wide' : '')}>
            {total}
            <Ink />
          </strong>
          <p>
            {active} {active === 1 ? 'conta ativa' : 'contas ativas'}
            {active < accounts.length && ' · Inclui os saldos das contas arquivadas.'}
          </p>
        </div>
        <CardFan selected={selected?.id} name={selected?.name} />
      </div>
      <div className="manage-heading">
        <h2>Saldos por conta</h2>
        <button className="btn" onClick={() => open({ kind: 'account' })}>
          <Plus size={19} aria-hidden /> Nova conta
        </button>
      </div>
      {!ordered.length && (
        <p className="empty">Adicione sua primeira conta para registrar o saldo e acompanhar o extrato.</p>
      )}
      <ul>
        {ordered.map((item) => (
          <li className="account-line" key={item.id} data-selected={selected?.id === item.id}>
            <h3 aria-label={item.name}>
              <button
                className="catalog-select"
                type="button"
                aria-pressed={selected?.id === item.id}
                onClick={() => select(item.id)}
              >
                <strong className="verbatim">{item.name}</strong>
                <small>
                  {accountTypes[item.type]}
                  {item.archived && ' · Arquivada'}
                </small>
              </button>
            </h3>
            <div className="account-amount">
              <strong className={!hidden && item.balance < 0 ? 'negative' : undefined}>
                {visibleAmount(item.balance, hidden)}
              </strong>
              <small>Saldo inicial {visibleAmount(item.initialBalance, hidden)}</small>
            </div>
            <button
              className="link account-statement"
              type="button"
              data-focus-key={'account-' + item.id}
              aria-label={'Ver extrato de ' + item.name}
              onClick={() => {
                select(item.id)
                openHistory(item.id)
              }}
            >
              Ver extrato <ArrowUpRight size={19} aria-hidden />
            </button>
            <CatalogActions
              item={item}
              edit={() => open({ kind: 'account', item })}
              toggle={() => open({ kind: 'account', item, action: 'toggle' })}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Categories({ categories, open, inspect, month }: ManageProps) {
  const [id, select] = useSelection()
  const selected =
    categories.find((item) => item.id === id) ?? categories.find((item) => !item.archived) ?? categories[0]
  function categoryLine(item: Category) {
    return (
      <li className="category-line" key={item.id} data-selected={item.id === selected?.id}>
        <button
          type="button"
          className="catalog-select"
          onClick={() => select(item.id)}
          aria-pressed={selected?.id === item.id}
        >
          <CategoryIcon category={item} />
          <strong className="verbatim">{item.name}</strong>
        </button>
        <button
          type="button"
          className="icon-btn category-trigger"
          data-focus-key={'category-' + item.id}
          title="Ver movimentações"
          aria-label={'Ver movimentações de ' + item.name}
          onClick={() => {
            select(item.id)
            inspect({ ...period(month), categoryId: item.id, type: item.type })
          }}
        >
          <ArrowUpRight size={21} aria-hidden />
        </button>
        <CatalogActions
          item={item}
          edit={() => open({ kind: 'category', item })}
          toggle={() => open({ kind: 'category', item, action: 'toggle' })}
        />
      </li>
    )
  }
  function group(type: Flow) {
    const items = categories.filter((item) => item.type === type)
    const active = items.filter((c) => !c.archived)
    const archived = items.filter((c) => c.archived)
    return (
      <section>
        <h3>
          {type === 'EXPENSE' ? 'Despesas' : 'Receitas'} <span>{active.length}</span>
        </h3>
        {active.length ? (
          <ul>{active.map(categoryLine)}</ul>
        ) : (
          <p className="empty">Nenhuma categoria ativa.</p>
        )}
        {!!archived.length && (
          <details className="manage-archived" open={archived.some((item) => item.id === selected?.id)}>
            <summary>Arquivadas ({archived.length})</summary>
            <ul>{archived.map(categoryLine)}</ul>
          </details>
        )}
      </section>
    )
  }
  return (
    <section className="panel manage-list">
      <div className="manage-hero coin-hero" ref={metalInteraction}>
        <Contours />
        <div>
          <div className="manage-label">
            {selected
              ? 'Categoria de ' +
                (selected.type === 'EXPENSE' ? 'despesa' : 'receita') +
                (selected.archived ? ' · Arquivada' : '')
              : 'Organize seus gastos'}
          </div>
          <strong className="manage-total verbatim">
            {selected?.name ?? 'Categorias'}
            <Ink key={selected?.id} />
          </strong>
          {selected && (
            <button
              className="link"
              type="button"
              data-focus-key="selected-category"
              onClick={() => inspect({ ...period(month), categoryId: selected.id, type: selected.type })}
            >
              Ver movimentações <ArrowUpRight size={18} aria-hidden />
            </button>
          )}
        </div>
        <Mint item={selected} />
      </div>
      <div className="manage-heading">
        <h2>Suas categorias</h2>
        <button className="btn" onClick={() => open({ kind: 'category' })}>
          <Plus size={19} aria-hidden /> Nova categoria
        </button>
      </div>
      <div className="category-groups">
        {group('EXPENSE')}
        {group('INCOME')}
      </div>
    </section>
  )
}
