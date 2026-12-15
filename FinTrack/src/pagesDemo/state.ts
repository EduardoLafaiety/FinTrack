import seed from '../../prisma/fintrack-demo.json'
import type { Account, Budget, Category, Entry, Frequency, Recurrence, User } from '../../shared/types'

export type Schedule = Recurrence & { referenceDate: string; lastConfirmedDate?: string }
export type RecordEntry = Entry & { recurrenceId?: string; occurrenceDate?: string }
export interface State {
  active: boolean
  user: User
  accounts: Omit<Account, 'balance'>[]
  categories: Category[]
  budgets: Omit<Budget, 'spent'>[]
  recurrences: Schedule[]
  entries: RecordEntry[]
}

export const today = seed.date
export const newId = () => crypto.randomUUID()

export function initialState(): State {
  // IDs estáveis permitem compartilhar os links dos exemplos entre abas.
  // Registros criados por visitantes recebem UUIDs e permanecem locais.
  const accounts = seed.accounts.map((row, index) => ({
    ...row, type: row.type as Account['type'], id: 'conta-' + (index + 1), archived: false,
  }))
  const categories = seed.categories.map((row, index) => ({
    ...row, type: row.type as Category['type'], id: 'categoria-' + (index + 1), archived: false,
  }))
  const accountId = (name: string) => accounts.find((row) => row.name === name)!.id
  const category = (name: string) => categories.find((row) => row.name === name)!
  return {
    active: true,
    user: { id: 'pages-demo', name: seed.name, email: seed.email, demo: true },
    accounts,
    categories,
    entries: seed.entries.map(({ date, amount, description, account, destination, category: name }, index) => ({
      id: 'lancamento-' + (index + 1), date, amount, description, accountId: accountId(account),
      type: name ? category(name).type : 'TRANSFER',
      categoryId: name ? category(name).id : null,
      destinationId: destination ? accountId(destination) : null,
    })),
    budgets: seed.budgets.map(({ category: name, ...row }, index) => ({
      ...row, id: 'orcamento-' + (index + 1), categoryId: category(name).id,
    })),
    recurrences: seed.recurrences.map(({ category: name, account, frequency, ...row }, index) => ({
      ...row, id: 'agenda-' + (index + 1), accountId: accountId(account), categoryId: category(name).id,
      type: category(name).type, frequency: frequency as Frequency, referenceDate: row.nextDate, paused: false,
    })),
  }
}

// O conteúdo é isolado por aba. Se o navegador não permitir armazenamento,
// a cópia em memória continua disponível até a próxima recarga.
const key = 'fintrack.pages.demo.v2'
let memory: string | null | undefined
export function loadState(): State | null {
  if (memory === undefined) {
    try {
      memory = sessionStorage.getItem(key)
    } catch {
      memory = null
    }
  }
  // Cada alteração é preparada em uma cópia antes de ser confirmada.
  try {
    return memory ? JSON.parse(memory) : null
  } catch {
    return null
  }
}

export function saveState(state: State) {
  memory = JSON.stringify(state)
  try {
    sessionStorage.setItem(key, memory)
  } catch {
    // Navegação privada ou limite de armazenamento atingido.
  }
}

export function fail(message: string, field?: string, status = 400): never {
  throw Response.json({ message, fields: field ? { [field]: message } : undefined }, { status })
}

export function find<T extends { id: string }>(rows: T[], id: string, field?: string): T {
  return rows.find((item) => item.id === id) ?? fail('Registro não encontrado.', field, 404)
}
