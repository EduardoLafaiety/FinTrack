import type { Prisma, Entry as RecordEntry } from '@prisma/client'
import type { Account, Entry, Filter, HistoryResult, Summary } from '../../shared/types.js'
import { asDate, isoDay, monthOffset, monthPeriod } from '../calendar.js'
import { prisma, type Db } from '../db.js'
import { required } from '../errors.js'
import { balances, cents, dailyBalances, totals } from './math.js'

export async function listAccounts(db: Db, userId: string, month?: string): Promise<Account[]> {
  const rows = await db.account.findMany({
    where: { userId },
    select: { id: true, name: true, type: true, initialBalance: true, archived: true },
    orderBy: [{ archived: 'asc' }, { name: 'asc' }],
  })
  // Uma linha por combinação de tipo, origem e destino, independentemente
  // da quantidade de lançamentos no extrato.
  const effects = await db.entry.groupBy({
    by: ['accountId', 'destinationId', 'type'],
    where: { userId, date: month ? { lt: monthPeriod(month).lt } : undefined },
    _sum: { amount: true },
  })
  const accounts = rows.map((a) => ({ ...a, initialBalance: cents(a.initialBalance) }))
  const current = balances(
    accounts,
    effects.map((e) => ({ ...e, amount: cents(e._sum.amount ?? 0n) })),
  )
  return accounts.map((a) => ({ ...a, balance: current.get(a.id) ?? a.initialBalance }))
}

export async function spending(db: Db, userId: string, month: string, accountId?: string) {
  const groups = await db.entry.groupBy({
    by: ['categoryId'],
    where: { userId, accountId, date: monthPeriod(month), type: 'EXPENSE' },
    _sum: { amount: true },
    orderBy: [{ _sum: { amount: 'desc' } }, { categoryId: 'asc' }],
  })
  return groups.map((g) => ({ categoryId: required(g.categoryId), amount: cents(g._sum.amount ?? 0n) }))
}

function entry({
  id,
  type,
  description,
  amount,
  date,
  accountId,
  categoryId,
  destinationId,
}: RecordEntry): Entry {
  return {
    id,
    type,
    description,
    amount: cents(amount),
    date: isoDay(date),
    accountId,
    categoryId,
    destinationId,
  }
}

export async function findEntry(userId: string, id: string) {
  return entry(required(await prisma.entry.findFirst({ where: { userId, id } })))
}

export const orderBy: Prisma.EntryOrderByWithRelationInput[] = [
  { date: 'desc' },
  { createdAt: 'desc' },
  { id: 'desc' },
]

export async function summary(db: Db, userId: string, month: string, accountId?: string): Promise<Summary> {
  const accounts = await listAccounts(db, userId, month)
  const balance = accountId
    ? required(accounts.find((a) => a.id === accountId) ?? null, 'accountId').balance
    : cents(accounts.reduce((sum, account) => sum + BigInt(account.balance), 0n))
  const scope = { userId, OR: accountId ? [{ accountId }, { destinationId: accountId }] : undefined }
  const date = monthPeriod(month)
  const recent = await db.entry.findMany({ where: { ...scope, date }, orderBy, take: 5 })
  const months = Array.from({ length: 6 }, (_, i) => monthOffset(month, i - 5))
  const groups = await db.entry.groupBy({
    by: ['date', 'type', 'accountId'],
    where: { ...scope, date: { gte: monthPeriod(months[0]).gte, lt: date.lt } },
    _sum: { amount: true },
  })
  const days = groups.map((g) => ({
    type: g.type,
    amount: cents(g._sum.amount ?? 0n),
    accountId: g.accountId,
    date: isoDay(g.date),
  }))
  const monthly = months.map((m) => ({ month: m, ...totals(days.filter((day) => day.date.startsWith(m))) }))
  const { income, expense } = monthly[monthly.length - 1]
  return {
    balance,
    income,
    expense,
    monthly,
    daily: dailyBalances(month, balance, days, accountId),
    spending: await spending(db, userId, month, accountId),
    recent: recent.map(entry),
  }
}

// Ambos os caminhos passam pelo mesmo predicado. Referências arquivadas
// continuam válidas como filtro, mas referências de terceiros são recusadas.
export async function matching(db: Db, userId: string, filter: Filter): Promise<Prisma.EntryWhereInput> {
  const { accountId, categoryId, type, from, to, search } = filter
  if (accountId) required(await db.account.findFirst({ where: { userId, id: accountId } }), 'accountId')
  if (categoryId) required(await db.category.findFirst({ where: { userId, id: categoryId } }), 'categoryId')
  return {
    userId,
    type,
    categoryId,
    OR: accountId ? [{ accountId }, { destinationId: accountId }] : undefined,
    date: { gte: from ? asDate(from) : undefined, lte: to ? asDate(to) : undefined },
    description: search ? { contains: search.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } : undefined,
  }
}

export async function history(
  db: Db,
  userId: string,
  filter: Filter & { page: number; pageSize: number },
): Promise<HistoryResult> {
  const where = await matching(db, userId, filter)
  const skip = (filter.page - 1) * filter.pageSize
  const rows = await db.entry.findMany({ where, orderBy, skip, take: filter.pageSize })
  const groups = await db.entry.groupBy({ by: ['type'], where, _sum: { amount: true }, _count: true })
  const total = groups.reduce((sum, group) => sum + group._count, 0)
  const period = totals(groups.map((g) => ({ type: g.type, amount: cents(g._sum.amount ?? 0n) })))
  return { items: rows.map(entry), total, ...period }
}
