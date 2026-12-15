import { useState } from 'react'
import { ArrowUpRight, ArrowDownRight, ArrowRight } from 'lucide-react'
import type { Summary } from '../shared/types'
import type { ManageProps } from './model'
import { date, money } from './ui'
import { BandArt, Saldo } from './Art'
import { BalanceGraph, Spending, MonthlyComparison } from './Charts'
import { Entries, ExportButton } from './History'
import { appUrl, go, period } from './navigation'

type Props = { summary: Summary; manage: ManageProps }
export function Overview({ summary, manage, toggle }: Props & { toggle: () => void }) {
  const { hidden, month, accounts, budgets, recurrences, inspect } = manage
  const { income, expense } = summary
  const alerts = budgets.filter((b) => b.spent / b.limit >= 0.8)
  const upcoming = recurrences.filter((r) => !r.paused).sort((a, b) => a.nextDate.localeCompare(b.nextDate))
  const recent = summary.recent.slice(0, 3)
  const [previewDay, setPreviewDay] = useState<string>()
  return (
    <>
      <section className="balance-band">
        <Saldo amount={summary.balance} hidden={hidden} toggle={toggle} />
        <div className="flows">
          <button type="button" data-focus-key="income" onClick={() => inspect({ type: 'INCOME' })}>
            Receitas <ArrowUpRight />
            <b>{hidden ? '••••' : money(income)}</b>
          </button>
          <button type="button" data-focus-key="expense" onClick={() => inspect({ type: 'EXPENSE' })}>
            Despesas <ArrowDownRight />
            <b>{hidden ? '••••' : money(expense)}</b>
          </button>
        </div>
        <BandArt />
      </section>
      {!accounts.length && (
        <section className="first-account">
          <h2>Comece pela sua primeira conta</h2>
          <p>Informe o nome, o tipo de conta e o saldo inicial. Você não precisa conectar o banco.</p>
          <button className="btn primary" onClick={() => manage.open({ kind: 'account' })}>
            Criar primeira conta <ArrowUpRight />
          </button>
        </section>
      )}
      <div className="overview-grid">
        <section className="evolution">
          <h2>Evolução do saldo</h2>
          <BalanceGraph summary={summary} manage={manage} previewDay={previewDay} />
          {alerts.map((b) => {
            const ratio = b.spent / b.limit
            const pct = ratio.toLocaleString('pt-BR', { style: 'percent', maximumFractionDigits: 1 })
            return (
              <button
                key={b.id}
                className="limit-alert"
                data-focus-key={'budget-' + b.id}
                onClick={() => inspect({ categoryId: b.categoryId, type: 'EXPENSE' })}
              >
                <span className="verbatim">{manage.categories.find((c) => c.id === b.categoryId)?.name}</span>
                <span className="meter">
                  <i style={{ width: Math.min(1, ratio) * 100 + '%' }} />
                </span>
                <span>{pct}</span>
                {ratio >= 1 && (
                  <small>
                    {b.spent > b.limit
                      ? 'Limite ultrapassado' + (hidden ? '' : ' em ' + money(b.spent - b.limit))
                      : 'Limite atingido'}
                  </small>
                )}
                {ratio < 1 && <span className="sr">do orçamento consumido</span>}
              </button>
            )
          })}
          {!alerts.length && budgets.length > 0 && (
            <a className="link" href={appUrl('orcamentos', month)}>
              Ver orçamentos <ArrowRight />
            </a>
          )}
        </section>
        <section className="latest">
          <h2>Movimentações</h2>
          {recent.length ? (
            <Entries items={recent} manage={manage} compact previewDay={setPreviewDay} />
          ) : (
            <p className="empty">Nenhuma movimentação neste mês.</p>
          )}
          <button className="link" type="button" data-focus-key="all" onClick={() => inspect(period(month))}>
            Ver todas <ArrowUpRight />
          </button>
        </section>
      </div>
      <div className="overview-grid below">
        <Spending summary={summary} manage={manage} />
        <section>
          <h2>Resultado do mês</h2>
          <b className="net">{hidden ? '••••' : (income > expense ? '+ ' : '') + money(income - expense)}</b>
          <h2>Próximos vencimentos</h2>
          {upcoming.length ? (
            upcoming.slice(0, 3).map((item) => (
              <a key={item.id} className="upcoming" href={appUrl('recorrencias', month)}>
                <span className="verbatim">
                  {item.description}
                  <small>{date(item.nextDate)}</small>
                </span>
                <b>{hidden ? '••••' : money(item.amount)}</b>
              </a>
            ))
          ) : (
            <p className="empty">Nenhum vencimento previsto.</p>
          )}
        </section>
      </div>
    </>
  )
}

export function Reports({ summary, manage }: Props) {
  const accountId = manage.selectedAccount
  return (
    <div className="reports">
      <div className="section-head report-pick">
        <label className="field">
          Conta
          <select
            className="verbatim"
            value={accountId || ''}
            onChange={(e) => go(appUrl('relatorios', manage.month, { accountId: e.target.value }))}
          >
            <option value="">Todas As Contas</option>
            {manage.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
                {a.archived ? ' (Arquivada)' : ''}
              </option>
            ))}
          </select>
        </label>
        <ExportButton filter={{ ...period(manage.month), accountId }} />
      </div>
      <div className="overview-grid">
        <section className="evolution">
          <h2>Evolução do saldo</h2>
          <BalanceGraph summary={summary} manage={manage} details />
        </section>
        <section>
          <h2>Resultado do mês</h2>
          <b className="net">{manage.hidden ? '••••' : money(summary.income - summary.expense)}</b>
          <p>Selecione uma data no gráfico para conferir as movimentações daquele dia.</p>
        </section>
      </div>
      <MonthlyComparison summary={summary} manage={manage} />
      <Spending summary={summary} manage={manage} />
    </div>
  )
}
