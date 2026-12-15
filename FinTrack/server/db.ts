import 'dotenv/config'
import { Prisma, PrismaClient } from '@prisma/client'

export const prisma = new PrismaClient()
export type Db = Prisma.TransactionClient

// Leituras que combinam totais e linhas devem refletir o mesmo instante.
export function snapshot<T>(read: (db: Db) => Promise<T>) {
  return prisma.$transaction(read, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
}

// Serializa somente operações do mesmo titular. A validação de uma referência
// ativa e o lançamento ficam atômicos em relação a um arquivamento concorrente.
export function change<T>(userId: string, write: (db: Db) => Promise<T>) {
  return prisma.$transaction(async (db) => {
    await db.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`
    return write(db)
  })
}
