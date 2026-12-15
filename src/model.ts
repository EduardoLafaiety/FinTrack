import type { Account, Budget, Category, Entry, Filter, Recurrence } from '../shared/types'

export type Editor =
  | { kind: 'account'; item?: Account; action?: 'toggle' }
  | { kind: 'category'; item?: Category; action?: 'toggle' }
  | { kind: 'budget'; item?: Budget }
  | { kind: 'recurrence'; item?: Recurrence; action?: 'confirm' | 'toggle' }
  | { kind: 'transaction'; item?: Entry; accountId?: string }

export interface ManageProps {
  accounts: Account[]
  categories: Category[]
  budgets: Budget[]
  recurrences: Recurrence[]
  month: string
  day: string
  hidden: boolean
  selectedAccount?: string
  confirmedId?: string
  inspect: (filter: Filter) => void
  editor: Editor | null
  open: (editor: Editor) => void
  close: () => void
  openHistory: (accountId: string) => void
  saved: (message: string, month?: string) => void
}
