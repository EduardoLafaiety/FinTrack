import type { Entry } from '../../shared/types.js'
import { asDate } from '../calendar.js'
import { checkAccount, checkCategory } from '../catalog/service.js'
import { change, type Db } from '../db.js'
import { invalid, required } from '../errors.js'

type Input = Omit<Entry, 'id'>

export async function validateEntry(
  db: Db,
  userId: string,
  data: Input,
  previous?: Pick<Entry, 'accountId' | 'destinationId' | 'categoryId'>,
) {
  const { type, accountId, destinationId, categoryId, description } = data
  await checkAccount(db, userId, accountId, 'accountId', previous?.accountId)
  if (type === 'TRANSFER') {
    if (categoryId) invalid('categoryId', 'Transferências não possuem categoria.')
    if (!destinationId) invalid('destinationId', 'Informe a conta de destino.')
    if (destinationId === accountId) invalid('destinationId', 'Escolha uma conta diferente da origem.')
    await checkAccount(db, userId, destinationId, 'destinationId', previous?.destinationId)
  } else {
    if (!description) invalid('description', 'Informe uma descrição.')
    if (destinationId) invalid('destinationId', 'Esta movimentação não tem destino.')
    if (!categoryId) invalid('categoryId', 'Selecione uma categoria.')
    await checkCategory(db, userId, categoryId, type, previous?.categoryId)
  }
}

export function saveEntry(userId: string, input: Input, id?: string) {
  return change(userId, async (db) => {
    const previous = id ? required(await db.entry.findFirst({ where: { userId, id } })) : undefined
    await validateEntry(db, userId, input, previous)
    const data = { ...input, date: asDate(input.date) }
    const select = { id: true }
    // A transferência é uma única linha. Não há saldos em cache para sincronizar.
    return id
      ? db.entry.update({ where: { id, userId }, data, select })
      : db.entry.create({ data: { ...data, userId }, select })
  })
}

export function deleteEntry(userId: string, id: string) {
  return change(userId, (db) => db.entry.delete({ where: { id, userId }, select: { id: true } }))
}
