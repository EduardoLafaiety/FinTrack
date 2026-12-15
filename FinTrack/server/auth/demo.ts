import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import data from '../../prisma/fintrack-demo.json' with { type: 'json' }
import type { User } from '../../shared/types.js'
import { asDate } from '../calendar.js'
import { change, type Db } from '../db.js'
import { Problem } from '../errors.js'

// Um espaço por navegador. As credenciais de uma demonstração não servem
// para o fluxo de senha e a API não expõe o e-mail interno de roteamento.
const demoScheme = 'demo-v1'
export const demoSeconds = 30 * 24 * 60 * 60
export const demoDay = data.date
export const demoUser = ({ id, name }: Pick<User, 'id' | 'name'>): User => ({
  id,
  name,
  email: data.email,
  demo: true,
})
export const isDemo = (passwordHash: string) => passwordHash === demoScheme

async function populate(db: Db, userId: string) {
  const accounts = await db.account.createManyAndReturn({
    data: data.accounts.map((row) => ({
      ...row,
      userId,
      type: z.enum(['CHECKING', 'SAVINGS']).parse(row.type),
    })),
  })
  const categories = await db.category.createManyAndReturn({
    data: data.categories.map((row) => ({
      ...row,
      userId,
      type: z.enum(['INCOME', 'EXPENSE']).parse(row.type),
    })),
  })
  function byName<T extends { name: string }>(list: T[], name: string) {
    const item = list.find((row) => row.name === name)
    if (!item) throw Error('Referência inválida na base de demonstração.')
    return item
  }
  await db.entry.createMany({
    data: data.entries.map(({ date, description, amount, account, category, destination }) => {
      const row = { userId, date: asDate(date), description, amount, accountId: byName(accounts, account).id }
      if (destination)
        return { ...row, type: 'TRANSFER' as const, destinationId: byName(accounts, destination).id }
      const item = byName(categories, category!)
      return { ...row, type: item.type, categoryId: item.id }
    }),
  })
  await db.budget.createMany({
    data: data.budgets.map(({ category, ...row }) => ({
      ...row,
      userId,
      categoryId: byName(categories, category).id,
    })),
  })
  await db.recurrence.createMany({
    data: data.recurrences.map(({ account, category, nextDate, frequency, ...row }) => {
      const item = byName(categories, category)
      const due = asDate(nextDate)
      return {
        ...row,
        userId,
        accountId: byName(accounts, account).id,
        categoryId: item.id,
        type: item.type,
        frequency: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']).parse(frequency),
        nextDate: due,
        referenceDate: due,
      }
    }),
  })
}

export async function createDemo(db: Db, keyHash: string) {
  const user = await db.user.create({
    data: {
      name: data.name,
      email: randomUUID() + '@demo.fintrack.invalid',
      passwordHash: demoScheme,
      sessions: { create: { hash: keyHash, expiresAt: new Date(Date.now() + demoSeconds * 1000) } },
    },
  })
  await populate(db, user.id)
  return demoUser(user)
}

export async function resetDemo(user: User) {
  if (!user.demo) throw new Problem(403, 'Apenas um espaço de demonstração pode ser restaurado.')
  return change(user.id, async (db) => {
    const userId = user.id
    const restored = await db.user.update({
      where: { id: userId, passwordHash: demoScheme },
      data: { name: data.name },
    })
    await db.entry.deleteMany({ where: { userId } })
    await db.budget.deleteMany({ where: { userId } })
    await db.recurrence.deleteMany({ where: { userId } })
    await db.account.deleteMany({ where: { userId } })
    await db.category.deleteMany({ where: { userId } })
    await populate(db, userId)
    return demoUser(restored)
  })
}
