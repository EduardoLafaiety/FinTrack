import type { Recurrence } from '../../shared/types.js'
import { asDate, followingDate, isoDay } from '../calendar.js'
import { checkAccount, checkCategory } from '../catalog/service.js'
import { change, prisma } from '../db.js'
import { invalid, Problem, required } from '../errors.js'
import { cents } from '../ledger/math.js'

type Input = Omit<Recurrence, 'id' | 'paused'> & { paused?: boolean }

export async function listRecurrences(userId: string): Promise<Recurrence[]> {
  const rows = await prisma.recurrence.findMany({
    where: { userId },
    orderBy: [{ paused: 'asc' }, { nextDate: 'asc' }, { id: 'asc' }],
  })
  return rows.map(
    ({ id, type, description, amount, accountId, categoryId, frequency, nextDate, paused }) => ({
      id,
      type,
      description,
      accountId,
      categoryId,
      frequency,
      paused,
      amount: cents(amount),
      nextDate: isoDay(nextDate),
    }),
  )
}

export function saveRecurrence(userId: string, input: Input, id?: string) {
  return change(userId, async (db) => {
    const old = id ? required(await db.recurrence.findFirst({ where: { userId, id } })) : undefined
    const paused = input.paused ? old : undefined
    await checkAccount(db, userId, input.accountId, 'accountId', paused?.accountId)
    await checkCategory(db, userId, input.categoryId, input.type, paused?.categoryId)

    const nextDate = asDate(input.nextDate)
    if (old?.lastConfirmedDate && nextDate <= old.lastConfirmedDate) {
      invalid('nextDate', 'Escolha uma data posterior à última confirmação.')
    }
    const referenceDate = old && isoDay(old.nextDate) === input.nextDate ? old.referenceDate : nextDate
    const data = { ...input, nextDate, referenceDate }
    const select = { id: true }
    return id
      ? db.recurrence.update({ where: { userId, id }, data, select })
      : db.recurrence.create({ data: { ...data, userId }, select })
  })
}

export function confirm(userId: string, id: string, date: string) {
  return change(userId, async (db) => {
    const row = required(await db.recurrence.findFirst({ where: { userId, id } }))
    const occurrenceDate = asDate(date)
    const select = { id: true }
    // A chave usa o vencimento original mesmo que a data contábil mude.
    const existing = await db.entry.findFirst({
      where: { userId, recurrenceId: id, occurrenceDate },
      select,
    })
    if (existing) return existing
    if (row.paused) throw new Problem(409, 'Retome a recorrência antes de confirmar.')
    if (date !== isoDay(row.nextDate)) throw new Problem(409, 'O vencimento mudou. Atualize a página.')
    const { accountId, categoryId, description, type, amount } = row
    await checkAccount(db, userId, accountId, 'accountId')
    await checkCategory(db, userId, categoryId, type)
    const entry = await db.entry.create({
      data: {
        userId,
        type,
        description,
        amount,
        accountId,
        categoryId,
        date: occurrenceDate,
        recurrenceId: id,
        occurrenceDate,
      },
      select,
    })
    const nextDate = followingDate(isoDay(row.referenceDate), date, row.frequency)
    await db.recurrence.update({
      where: { userId, id },
      data: { nextDate: asDate(nextDate), lastConfirmedDate: occurrenceDate },
    })
    return entry
  })
}
