import type { Budget } from '../../shared/types.js'
import { checkCategory } from '../catalog/service.js'
import { change, snapshot } from '../db.js'
import { required } from '../errors.js'
import { cents } from '../ledger/math.js'
import { spending } from '../ledger/queries.js'

export function listBudgets(userId: string, month: string): Promise<Budget[]> {
  return snapshot(async (db) => {
    const rows = await db.budget.findMany({
      where: { userId, month },
      orderBy: { category: { name: 'asc' } },
    })
    const groups = await spending(db, userId, month)
    const byCategory = new Map(groups.map((group) => [group.categoryId, group.amount]))
    return rows.map(({ id, categoryId, limit }) => ({
      id,
      categoryId,
      month,
      limit: cents(limit),
      spent: byCategory.get(categoryId) ?? 0,
    }))
  })
}

export function saveBudget(userId: string, data: Omit<Budget, 'id' | 'spent'>, id?: string) {
  return change(userId, async (db) => {
    const previous = id ? required(await db.budget.findFirst({ where: { userId, id } })) : undefined
    await checkCategory(db, userId, data.categoryId, 'EXPENSE', previous?.categoryId)
    const select = { id: true }
    return id
      ? db.budget.update({ where: { userId, id }, data, select })
      : db.budget.create({ data: { ...data, userId }, select })
  })
}

export function deleteBudget(userId: string, id: string) {
  return change(userId, (db) => db.budget.delete({ where: { userId, id }, select: { id: true } }))
}
