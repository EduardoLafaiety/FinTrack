import type { AccountType, Category, Flow } from '../../shared/types.js'
import { change, type Db, prisma } from '../db.js'
import { invalid, required } from '../errors.js'

type AccountInput = { name: string; type: AccountType; initialBalance: number; archived?: boolean }
type CategoryInput = Omit<Category, 'id' | 'archived'> & { archived?: boolean }

export async function checkAccount(
  db: Db,
  userId: string,
  id: string,
  field: 'accountId' | 'destinationId',
  previous?: string | null,
) {
  const account = required(await db.account.findFirst({ where: { userId, id } }), field)
  if (account.archived && previous !== id) invalid(field, 'Selecione uma conta ativa.')
}

export async function checkCategory(
  db: Db,
  userId: string,
  id: string,
  type: Flow,
  previous?: string | null,
) {
  const category = required(await db.category.findFirst({ where: { userId, id } }), 'categoryId')
  if (category.archived && previous !== id) invalid('categoryId', 'Selecione uma categoria ativa.')
  if (category.type !== type) invalid('categoryId', 'Categoria incompatível com o tipo selecionado.')
}

export function listCategories(userId: string): Promise<Category[]> {
  return prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, type: true, color: true, icon: true, archived: true },
    orderBy: [{ archived: 'asc' }, { name: 'asc' }],
  })
}

export function saveAccount(userId: string, data: AccountInput, id?: string) {
  return change(userId, async (db) => {
    const select = { id: true }
    if (!id) return db.account.create({ data: { ...data, userId }, select })
    const updated = await db.account.update({ where: { userId, id }, data, select })
    if (data.archived) {
      await db.recurrence.updateMany({ where: { userId, accountId: id }, data: { paused: true } })
    }
    return updated
  })
}

export function saveCategory(userId: string, data: CategoryInput, id?: string) {
  return change(userId, async (db) => {
    const select = { id: true }
    if (!id) return db.category.create({ data: { ...data, userId }, select })
    const old = required(await db.category.findFirst({ where: { userId, id } }))
    if (old.type !== data.type) invalid('type', 'O tipo da categoria não pode ser alterado.')
    const updated = await db.category.update({ where: { userId, id }, data, select })
    if (data.archived) {
      await db.recurrence.updateMany({ where: { userId, categoryId: id }, data: { paused: true } })
    }
    return updated
  })
}

export function deleteCategory(userId: string, id: string, replacementId?: string) {
  return change(userId, async (db) => {
    const source = required(
      await db.category.findFirst({
        where: { userId, id },
        select: { type: true, _count: { select: { entries: true, budgets: true, recurrences: true } } },
      }),
    )
    const where = { userId, categoryId: id }
    if (replacementId) {
      if (replacementId === id) invalid('replacementId', 'Escolha outra categoria.')
      const target = required(
        await db.category.findFirst({ where: { userId, id: replacementId } }),
        'replacementId',
      )
      if (target.archived || target.type !== source.type)
        invalid('replacementId', 'Escolha uma categoria ativa do mesmo tipo.')
      if (source._count.budgets) {
        const months = await db.budget.findMany({ where, select: { month: true } })
        const conflict = await db.budget.findFirst({
          where: { userId, categoryId: replacementId, month: { in: months.map((b) => b.month) } },
        })
        if (conflict)
          invalid(
            'replacementId',
            'O destino já possui um limite no mesmo mês. Ajuste os orçamentos antes de continuar.',
          )
      }
      const data = { categoryId: replacementId }
      await db.entry.updateMany({ where, data })
      await db.budget.updateMany({ where, data })
      await db.recurrence.updateMany({ where, data })
    } else if (Object.values(source._count).some((count) => count > 0)) {
      invalid(
        'replacementId',
        'Escolha uma categoria para receber os lançamentos, orçamentos ou recorrências vinculados.',
      )
    }
    return db.category.delete({ where: { userId, id }, select: { id: true } })
  })
}
