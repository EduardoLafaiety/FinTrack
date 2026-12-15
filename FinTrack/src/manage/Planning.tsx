import { CircleAlert, Check, ArrowUpRight, Pause, Pencil, Play, Plus, TriangleAlert } from 'lucide-react'
import type { Budget, Category, Recurrence } from '../../shared/types'
import type { ManageProps } from '../model'
import { CategoryIcon, date, months } from '../ui'
import { period } from '../navigation'
import { frequencies } from './labels'
import { visibleAmount } from './display'
import { Dial, Ink, metalInteraction } from './Metal'

function usage(spent: number, limit: number) {
  const percentage = (spent / limit) * 100
  // Não arredondar um valor próximo do limite para um estado ainda não alcançado.
  if (percentage >= 99.95 && spent < limit) return '<100%'
  if (percentage < 100.05 && spent > limit) return '>100%'
  if (percentage >= 79.95 && percentage < 80) return '<80%'
  return percentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'
}

function BudgetLine({ item, category, manage }: { item: Budget; category: Category; manage: ManageProps }) {
  const { hidden, inspect, open } = manage
  const remaining = item.limit - item.spent
  const caution = item.spent * 5 >= item.limit * 4
  const status =
    remaining < 0
      ? 'Limite ultrapassado'
      : remaining === 0
        ? 'Limite atingido'
        : caution
          ? 'Perto do limite'
          : 'Dentro do limite'
  const Alert = remaining < 0 ? TriangleAlert : CircleAlert
  const width = Math.min(100, (item.spent / item.limit) * 100)
  return (
    <li className="budget-line" data-over={remaining < 0}>
      <div className="budget-detail">
        <h3>
          <span className="verbatim">{category.name}</span>
          {category.archived && ' (arquivada)'}
        </h3>
        <p>
          <strong>{visibleAmount(item.spent, hidden)}</strong> gastos de {visibleAmount(item.limit, hidden)}
        </p>
      </div>
      <div className="budget-status">
        <strong className={remaining < 0 ? 'negative' : caution ? 'positive' : undefined}>
          {caution && <Alert size={17} aria-hidden />}
          {status}
        </strong>
        <p>
          {remaining < 0
            ? visibleAmount(-remaining, hidden) + ' em excesso'
            : visibleAmount(remaining, hidden) + ' disponíveis'}
        </p>
      </div>
      <button
        type="button"
        className="icon-btn"
        title="Editar orçamento"
        aria-label={'Editar orçamento de ' + category.name}
        onClick={() => open({ kind: 'budget', item })}
      >
        <Pencil size={20} aria-hidden />
      </button>
      <button
        className="budget-trigger"
        type="button"
        data-focus-key={'budget-' + item.id}
        aria-label={'Ver despesas de ' + category.name + ', ' + usage(item.spent, item.limit) + ' do limite'}
        onClick={() => inspect({ ...period(item.month), type: 'EXPENSE', categoryId: item.categoryId })}
      >
        <span className="budget-track" aria-hidden="true">
          <span style={{ width: width + '%' }} />
        </span>
        <strong>{usage(item.spent, item.limit)}</strong>
        <ArrowUpRight size={20} aria-hidden />
      </button>
    </li>
  )
}

export function Budgets(props: ManageProps) {
  const { budgets, open, hidden, categories } = props
  const limit = budgets.reduce((sum, item) => sum + item.limit, 0)
  const spent = budgets.reduce((sum, item) => sum + item.spent, 0)
  const remaining = limit - spent
  return (
    <section className="panel manage-list budget-list">
      <div className="manage-hero budget-hero" ref={metalInteraction}>
        <div>
          <div className="manage-label">Gastos nas categorias com limite</div>
          <strong className="manage-total">
            {visibleAmount(spent, hidden)}
            <Ink />
          </strong>
          <p>Soma dos limites · {visibleAmount(limit, hidden)}</p>
        </div>
        {limit > 0 && (
          <div className="budget-total">
            <Dial value={spent / limit} divisions={20} />
            <div>
              <strong>{usage(spent, limit)}</strong>
              <p>
                {visibleAmount(Math.abs(remaining), hidden)} {remaining < 0 ? 'acima do total' : 'até o total'}
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="manage-heading">
        <h2>Limites do mês</h2>
        <button className="btn" onClick={() => open({ kind: 'budget' })}>
          <Plus size={19} aria-hidden /> Novo orçamento
        </button>
      </div>
      {budgets.length ? (
        <ul>
          {budgets.map((item) => {
            const category = categories.find((c) => c.id === item.categoryId)
            return category && <BudgetLine key={item.id} item={item} category={category} manage={props} />
          })}
        </ul>
      ) : (
        <p className="empty">
          Nenhum orçamento neste mês. Defina um limite por categoria para acompanhar os gastos.
        </p>
      )}
    </section>
  )
}

function RecurringLine({ item, props, next }: { item: Recurrence; props: ManageProps; next: boolean }) {
  const { accounts, categories, open, hidden, day, confirmedId } = props
  const account = accounts.find((a) => a.id === item.accountId)
  const category = categories.find((c) => c.id === item.categoryId)
  const income = item.type === 'INCOME'
  const late = !item.paused && item.nextDate < day
  const canConfirm = !item.paused && item.nextDate <= day
  const inactive = account?.archived || category?.archived
  const Toggle = item.paused ? Play : Pause
  const toggle = item.paused ? 'Retomar' : 'Pausar'
  const completed = item.id === confirmedId
  return (
    <li className="recurring-line" data-next={next} data-completed={completed}>
      <div className="recurring-date">
        <span className="date-mark" aria-hidden="true">
          {completed && <Check size={17} />}
        </span>
        <strong>
          <time dateTime={item.nextDate}>{date(item.nextDate)}</time>
        </strong>
        <p>
          <span>{frequencies[item.frequency]}</span>
          {late && <strong className="negative"> · Em atraso</strong>}
          {!item.paused && day === item.nextDate && <strong> · Hoje</strong>}
        </p>
      </div>
      <div className="recurring-description">
        {category && <CategoryIcon category={category} />}
        <div>
          <h3 className="verbatim">{item.description}</h3>
          <p className="verbatim">
            {category?.name} · {account?.name}
          </p>
          {inactive && <p>Use uma conta e uma categoria ativas para retomar.</p>}
        </div>
      </div>
      <strong className={'recurring-amount ' + (income ? 'positive' : '')}>
        {income ? '+ ' : '− '}
        {visibleAmount(item.amount, hidden)}
      </strong>
      <div className="manage-actions">
        {canConfirm && (
          <button
            type="button"
            className="btn small"
            onClick={() => open({ kind: 'recurrence', item, action: 'confirm' })}
            aria-label={'Confirmar ' + item.description}
            title={income ? 'Marcar como recebida' : 'Marcar como paga'}
          >
            Confirmar
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          title="Editar"
          aria-label={'Editar ' + item.description}
          onClick={() => open({ kind: 'recurrence', item })}
        >
          <Pencil size={19} aria-hidden />
        </button>
        {!inactive && (
          <button
            type="button"
            className="icon-btn"
            title={toggle}
            aria-label={toggle + ' ' + item.description}
            onClick={() => open({ kind: 'recurrence', item, action: 'toggle' })}
          >
            <Toggle size={20} aria-hidden />
          </button>
        )}
      </div>
    </li>
  )
}

export function Recurrences(props: ManageProps) {
  const ordered = [...props.recurrences].sort((a, b) => a.nextDate.localeCompare(b.nextDate))
  const active = ordered.filter((item) => !item.paused)
  const paused = ordered.filter((item) => item.paused)
  const first = active[0]
  const [year, month, day] = first ? first.nextDate.split('-').map(Number) : []
  const daysInMonth = first && new Date(year, month, 0).getDate()
  const row = (item: Recurrence) => (
    <RecurringLine key={item.id} item={item} props={props} next={item === first} />
  )
  return (
    <section className="panel manage-list recurring-groups">
      {first && (
        <div className="manage-hero due-hero" ref={metalInteraction}>
          <div>
            <div className="manage-label">
              {first.nextDate < props.day ? 'Vencimento em atraso' : 'Próximo vencimento'}
            </div>
            <time className="manage-total" dateTime={first.nextDate}>
              {first.nextDate.slice(8)}{' '}
              <em>{months[Number(first.nextDate.slice(5, 7)) - 1].toLowerCase()}</em>
              <Ink />
            </time>
            <p>
              <span className="verbatim">{first.description}</span> · {visibleAmount(first.amount, props.hidden)}
            </p>
          </div>
          <div className="due-count">
            <Dial value={day / daysInMonth} divisions={daysInMonth} />
            <div>
              <strong>{active.length}</strong>
              <p>{active.length === 1 ? 'recorrência ativa' : 'recorrências ativas'}</p>
            </div>
          </div>
        </div>
      )}
      <div className="manage-heading">
        <h2>Próximos vencimentos</h2>
        <button className="btn" onClick={() => props.open({ kind: 'recurrence' })}>
          <Plus size={19} aria-hidden /> Nova recorrência
        </button>
      </div>
      {active.length ? (
        <>
          <p className="manage-hint">Confirme a partir do vencimento para incluir no saldo.</p>
          <ul>{active.map(row)}</ul>
        </>
      ) : (
        <p className="empty">Nenhum vencimento previsto. Cadastre uma receita ou despesa recorrente.</p>
      )}
      {!!paused.length && (
        <section>
          <div className="manage-heading">
            <h2>Pausadas</h2>
          </div>
          <ul>{paused.map(row)}</ul>
        </section>
      )}
    </section>
  )
}
