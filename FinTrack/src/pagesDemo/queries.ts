import { monthOffset } from '../../server/calendar'
import { balances, cents, dailyBalances, totals } from '../../server/ledger/math'
import type { Entry, Filter, Summary } from '../../shared/types'
import { fail, find, today, type State } from './state'

function byName(a: { archived: boolean; name: string }, b: { archived: boolean; name: string }) {
  return Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'pt-BR')
}

function accounts(state: State, month?: string) {
  const entries = month ? state.entries.filter((row) => row.date.slice(0, 7) <= month) : state.entries
  const sums = balances(state.accounts, entries)
  return state.accounts.map((row) => ({ ...row, balance: sums.get(row.id)! })).sort(byName)
}

function matching(state: State, { from, to, accountId, categoryId, type, search }: Filter) {
  if (from && to && from > to) fail('A data final não pode preceder a inicial.', 'to')
  const term = search?.trim().toLocaleLowerCase('pt-BR')
  return state.entries.filter((e) =>
    (!from || e.date >= from) && (!to || e.date <= to) &&
    (!accountId || e.accountId === accountId || e.destinationId === accountId) &&
    (!categoryId || e.categoryId === categoryId) && (!type || e.type === type) &&
    (!term || e.description.toLocaleLowerCase('pt-BR').includes(term)),
  ).reverse().sort((a, b) => b.date.localeCompare(a.date))
}

function spending(entries: Entry[]) {
  const sums = new Map<string, bigint>()
  for (const { categoryId, type, amount } of entries) {
    if (type === 'EXPENSE' && categoryId)
      sums.set(categoryId, (sums.get(categoryId) ?? 0n) + BigInt(amount))
  }
  return Array.from(sums, ([categoryId, value]) => ({ categoryId, amount: cents(value) }))
    .sort((a, b) => b.amount - a.amount)
}

function summary(state: State, month: string, accountId?: string): Summary {
  const rows = accounts(state, month)
  const balance = accountId
    ? find(rows, accountId).balance
    : cents(rows.reduce((sum, a) => sum + BigInt(a.balance), 0n))
  const entries = matching(state, { accountId })
  const selected = entries.filter((e) => e.date.startsWith(month))
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const key = monthOffset(month, i - 5)
    return { month: key, ...totals(entries.filter((e) => e.date.startsWith(key))) }
  })
  return {
    balance, ...totals(selected), monthly, recent: selected.slice(0, 5),
    daily: dailyBalances(month, balance, selected, accountId),
    spending: spending(selected),
  }
}

function csv(state: State, entries: Entry[]) {
  const names = { INCOME: 'Receita', EXPENSE: 'Despesa', TRANSFER: 'Transferência' }
  const cell = (value: string) => {
    const text = /^\s*[=+@-]/.test(value) ? "'" + value : value
    return /[;"\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
  }
  const rows = ['Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)']
  for (const e of entries) {
    rows.push([
      e.date, names[e.type], e.description, find(state.accounts, e.accountId).name,
      e.destinationId ? find(state.accounts, e.destinationId).name : '',
      e.categoryId ? find(state.categories, e.categoryId).name : '',
      Math.trunc(e.amount / 100) + ',' + String(e.amount % 100).padStart(2, '0'),
    ].map(cell).join(';'))
  }
  return new Response('\uFEFF' + rows.join('\r\n') + '\r\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  })
}

export function query(state: State, url: URL): Response {
  const { month = today.slice(0, 7), accountId, page, pageSize } = Object.fromEntries(url.searchParams)
  switch (url.pathname) {
    case '/auth/me':
      return Response.json(state.user)
    case '/accounts':
      return Response.json(accounts(state, url.searchParams.get('month') ?? undefined))
    case '/categories':
      return Response.json(state.categories.sort(byName))
    case '/recurrences':
      return Response.json(state.recurrences.sort((a, b) =>
        Number(a.paused) - Number(b.paused) || a.nextDate.localeCompare(b.nextDate),
      ))
    case '/budgets': {
      const usages = spending(state.entries.filter((e) => e.date.startsWith(month)))
      const budgets = state.budgets.filter((item) => item.month === month).map((item) => ({
        ...item, spent: usages.find((usage) => usage.categoryId === item.categoryId)?.amount ?? 0,
      }))
      return Response.json(budgets.sort((a, b) =>
        find(state.categories, a.categoryId).name.localeCompare(find(state.categories, b.categoryId).name, 'pt-BR'),
      ))
    }
    case '/summary':
      return Response.json(summary(state, month, accountId))
    case '/transactions/export':
    case '/transactions': {
      const entries = matching(state, Object.fromEntries(url.searchParams))
      if (url.pathname.endsWith('/export')) return csv(state, entries)
      const limit = Math.min(100, Math.max(1, Number(pageSize) || 10))
      const offset = Math.max(0, (Number(page) || 1) - 1) * limit
      return Response.json({ items: entries.slice(offset, offset + limit), total: entries.length, ...totals(entries) })
    }
    default: {
      const detail = /^\/transactions\/([^/]+)$/.exec(url.pathname)
      if (detail) return Response.json(find(state.entries, detail[1]))
      return fail('Consulta não encontrada.', undefined, 404)
    }
  }
}
