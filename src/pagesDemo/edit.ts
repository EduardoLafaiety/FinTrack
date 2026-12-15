import { z } from 'zod'
import { followingDate } from '../../server/calendar'
import type { Flow } from '../../shared/types'
import { fail, find, newId, today, type State } from './state'

const money = z.int().min(-99_999_999_999).max(99_999_999_999)
const amount = money.positive('Informe um valor positivo.')
const name = z.string().trim().min(1, 'Informe um nome.').max(60)
const flow = z.enum(['INCOME', 'EXPENSE'])
const effective = z.iso.date().refine((date) => date <= today, 'Use hoje ou uma data anterior.')
const account = z.object({
  name, type: z.enum(['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT', 'OTHER']),
  initialBalance: money, archived: z.boolean().default(false),
})
const category = z.object({
  name, type: flow, archived: z.boolean().default(false), icon: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
  color: z.string().regex(/^#[\da-f]{6}$/i),
})
const entry = z.object({
  type: z.enum(['INCOME', 'EXPENSE', 'TRANSFER']), amount, date: effective,
  description: z.string().trim().max(160).default(''), accountId: z.string(),
  categoryId: z.string().nullable().default(null), destinationId: z.string().nullable().default(null),
})
const budget = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), categoryId: z.string(), limit: amount })
const recurring = z.object({
  type: flow, description: z.string().trim().min(1).max(160), amount,
  frequency: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']), nextDate: z.iso.date(),
  paused: z.boolean().default(false), accountId: z.string(), categoryId: z.string(),
})

function checkCategory(state: State, id: string, type: Flow, previous?: string | null) {
  const item = find(state.categories, id, 'categoryId')
  if (item.type !== type || (item.archived && previous !== id))
    fail('Escolha uma categoria ativa do mesmo tipo.', 'categoryId')
}

function checkAccount(state: State, id: string, previous?: string | null, field = 'accountId') {
  if (find(state.accounts, id, field).archived && previous !== id)
    fail('Selecione uma conta ativa.', field)
}

function removeCategory(state: State, id: string, body: unknown) {
  const source = find(state.categories, id)
  const { replacementId } = z.object({ replacementId: z.string().optional() }).parse(body ?? {})
  const linked = [...state.entries, ...state.recurrences, ...state.budgets].filter((item) => item.categoryId === id)
  if (linked.length && !replacementId) fail('Escolha uma categoria para receber os vínculos.', 'replacementId')
  if (replacementId) {
    const target = find(state.categories, replacementId, 'replacementId')
    if (target.id === id || target.archived || target.type !== source.type)
      fail('Escolha outra categoria ativa do mesmo tipo.', 'replacementId')
    const months = new Set(state.budgets.filter((item) => item.categoryId === id).map((item) => item.month))
    if (state.budgets.some((item) => item.categoryId === replacementId && months.has(item.month)))
      fail('O destino já tem um limite no mesmo mês.', 'replacementId')
    for (const item of linked) item.categoryId = replacementId
  }
  state.categories = state.categories.filter((item) => item.id !== id)
}

function confirm(state: State, id: string, body: unknown) {
  const row = find(state.recurrences, id)
  const { date } = z.object({ date: effective }).parse(body)
  const existing = state.entries.find((e) => e.recurrenceId === id && e.occurrenceDate === date)
  if (existing) return { id: existing.id }
  if (row.paused || row.nextDate !== date) fail('Confira o vencimento e o estado da recorrência.')
  const { accountId, categoryId, type, amount, description } = row
  checkAccount(state, accountId)
  checkCategory(state, categoryId, type)
  const entryId = newId()
  state.entries.push({
    id: entryId, date, accountId, categoryId, type, amount, description, destinationId: null,
    recurrenceId: id, occurrenceDate: date,
  })
  row.lastConfirmedDate = date
  row.nextDate = followingDate(row.referenceDate, date, row.frequency)
  return { id: entryId }
}

function put<T extends { id: string }>(items: T[], data: T, updating: boolean) {
  if (updating) Object.assign(find(items, data.id), data)
  else items.push(data)
}

export function edit(state: State, path: string, method: string, body: unknown) {
  if (path === '/profile' && method === 'PUT') {
    state.user.name = z.object({ name }).parse(body).name
    return state.user
  }
  const [, resource, itemId, action] = path.split('/')
  if (resource === 'recurrences' && method === 'POST' && action === 'confirm')
    return confirm(state, itemId, body)
  if (method === 'DELETE' && itemId) {
    if (resource === 'categories') removeCategory(state, itemId, body)
    else if (resource === 'budgets') state.budgets = state.budgets.filter((item) => item.id !== itemId)
    else if (resource === 'transactions') state.entries = state.entries.filter((item) => item.id !== itemId)
    else fail('Remoção indisponível.')
    return { id: itemId }
  }
  const updating = method === 'PUT'
  if (action || !(updating ? itemId : method === 'POST' && !itemId)) fail('Operação inválida.')
  const id = itemId || newId()
  switch (resource) {
    case 'accounts':
    case 'categories': {
      const data = resource === 'accounts' ? account.parse(body) : category.parse(body)
      if (state[resource].some((item) => item.id !== id && item.name === data.name))
        fail('Este nome já está em uso.', 'name')
      if ('initialBalance' in data) put(state.accounts, { ...data, id }, updating)
      else {
        if (updating && find(state.categories, id).type !== data.type)
          fail('O tipo da categoria não pode ser alterado.', 'type')
        put(state.categories, { ...data, id }, updating)
      }
      if (data.archived) {
        for (const r of state.recurrences)
          if (r.accountId === id || r.categoryId === id) r.paused = true
      }
      break
    }
    case 'transactions': {
      const data = entry.parse(body)
      const old = updating ? find(state.entries, id) : undefined
      checkAccount(state, data.accountId, old?.accountId)
      if (data.type === 'TRANSFER') {
        if (!data.destinationId || data.destinationId === data.accountId)
          fail('Escolha uma conta diferente da origem.', 'destinationId')
        checkAccount(state, data.destinationId, old?.destinationId, 'destinationId')
        data.categoryId = null
      } else {
        if (!data.description) fail('Informe uma descrição.', 'description')
        if (!data.categoryId) fail('Escolha uma categoria.', 'categoryId')
        checkCategory(state, data.categoryId, data.type, old?.categoryId)
        data.destinationId = null
      }
      put(state.entries, { ...data, id }, updating)
      break
    }
    case 'budgets': {
      const data = budget.parse(body)
      const old = updating ? find(state.budgets, id) : undefined
      checkCategory(state, data.categoryId, 'EXPENSE', old?.categoryId)
      if (state.budgets.some((b) => b.id !== id && b.categoryId === data.categoryId && b.month === data.month))
        fail('Já existe um limite para esta categoria neste mês.', 'categoryId')
      put(state.budgets, { ...data, id }, updating)
      break
    }
    case 'recurrences': {
      const data = recurring.parse(body)
      const old = updating ? find(state.recurrences, id) : undefined
      checkAccount(state, data.accountId, data.paused ? old?.accountId : undefined)
      checkCategory(state, data.categoryId, data.type, data.paused ? old?.categoryId : undefined)
      if (old?.lastConfirmedDate && data.nextDate <= old.lastConfirmedDate)
        fail('Escolha uma data posterior à última confirmação.', 'nextDate')
      const referenceDate = old?.nextDate === data.nextDate ? old.referenceDate : data.nextDate
      put(state.recurrences, { ...data, id, referenceDate }, updating)
      break
    }
    default:
      fail('Operação indisponível na demonstração.', undefined, 404)
  }
  return { id }
}
