import type { Account, Entry } from '../../shared/types.js'

// A API representa centavos por inteiros seguros. No banco, inclusive nas
// somas parciais, usamos bigint. Nunca arredondar um agregado silenciosamente.
export function cents(value: bigint) {
  const result = Number(value)
  if (!Number.isSafeInteger(result)) throw new RangeError('Total fora da faixa exata.')
  return result
}

export function totals(entries: Pick<Entry, 'type' | 'amount'>[]) {
  let income = 0n
  let expense = 0n
  for (const { type, amount } of entries) {
    if (type === 'INCOME') income += BigInt(amount)
    if (type === 'EXPENSE') expense += BigInt(amount)
  }
  return { income: cents(income), expense: cents(expense) }
}

export function balances(
  accounts: Pick<Account, 'id' | 'initialBalance'>[],
  entries: Pick<Entry, 'type' | 'amount' | 'accountId' | 'destinationId'>[],
) {
  const result = new Map(accounts.map(({ id, initialBalance }) => [id, BigInt(initialBalance)]))
  for (const { type, amount, accountId, destinationId } of entries) {
    const value = BigInt(amount)
    const current = result.get(accountId) ?? 0n
    result.set(accountId, type === 'INCOME' ? current + value : current - value)
    if (type === 'TRANSFER' && destinationId) {
      result.set(destinationId, (result.get(destinationId) ?? 0n) + value)
    }
  }
  return new Map(Array.from(result, ([id, value]) => [id, cents(value)]))
}

// Retrocede desde o fechamento do mês. Cada ponto já inclui todas as
// movimentações da data, inclusive as transferências do extrato individual.
export function dailyBalances(
  month: string,
  closing: number,
  entries: Pick<Entry, 'date' | 'amount' | 'type' | 'accountId'>[],
  accountId?: string,
) {
  const changes = new Map<string, bigint>([[month + '-01', 0n]])
  for (const entry of entries) {
    if (!entry.date.startsWith(month)) continue
    const amount = BigInt(entry.amount)
    let delta: bigint
    if (entry.type === 'TRANSFER') {
      delta = !accountId ? 0n : entry.accountId === accountId ? -amount : amount
    } else {
      delta = entry.type === 'INCOME' ? amount : -amount
    }
    changes.set(entry.date, (changes.get(entry.date) ?? 0n) + delta)
  }
  let total = BigInt(closing)
  const result = []
  for (const date of [...changes.keys()].sort().reverse()) {
    result.push({ date, balance: cents(total) })
    total -= changes.get(date)!
  }
  return result.reverse()
}
