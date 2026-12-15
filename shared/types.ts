export type Flow = 'INCOME' | 'EXPENSE'
export type Kind = Flow | 'TRANSFER'
export type Frequency = 'WEEKLY' | 'MONTHLY' | 'YEARLY'
export type AccountType = 'CHECKING' | 'SAVINGS' | 'CASH' | 'INVESTMENT' | 'OTHER'
export interface User {
  id: string
  name: string
  email: string
  demo?: boolean
}
export interface Account {
  id: string
  name: string
  type: AccountType
  initialBalance: number
  balance: number
  archived: boolean
}
export interface Category {
  id: string
  name: string
  type: Flow
  icon: string
  color: string
  archived: boolean
}
export interface Entry {
  id: string
  type: Kind
  description: string
  date: string
  amount: number
  accountId: string
  destinationId: string | null
  categoryId: string | null
}
export interface Budget {
  id: string
  month: string
  categoryId: string
  limit: number
  spent: number
}
export interface Recurrence {
  id: string
  type: Flow
  description: string
  amount: number
  accountId: string
  categoryId: string
  frequency: Frequency
  nextDate: string
  paused: boolean
}
export interface Filter {
  from?: string
  to?: string
  type?: Kind
  categoryId?: string
  accountId?: string
  search?: string
}
export interface HistoryResult {
  items: Entry[]
  total: number
  income: number
  expense: number
}
export interface Monthly {
  month: string
  income: number
  expense: number
}
export interface Summary {
  daily: { date: string; balance: number }[]
  balance: number
  income: number
  expense: number
  monthly: Monthly[]
  spending: { categoryId: string; amount: number }[]
  recent: Entry[]
}
export interface ApiError {
  message: string
  fields?: Record<string, string>
}
