import type { Filter } from '../../shared/types.js'
import { isoDay } from '../calendar.js'
import type { Db } from '../db.js'
import { matching, orderBy } from './queries.js'

const typeNames = { INCOME: 'Receita', EXPENSE: 'Despesa', TRANSFER: 'Transferência' }

function cell(value: string) {
  // Evita interpretação como fórmula ao abrir descrições e nomes em planilhas.
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value
  return /[;"\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

function reais(amount: bigint) {
  return String(amount / 100n) + ',' + String(amount % 100n).padStart(2, '0')
}

export async function exportHistory(db: Db, userId: string, filter: Filter) {
  const where = await matching(db, userId, filter)
  const name = { select: { name: true } }
  const rows = await db.entry.findMany({
    where,
    orderBy,
    include: { account: name, destination: name, category: name },
  })
  const lines = ['Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)']
  for (const row of rows) {
    lines.push(
      [
        isoDay(row.date),
        typeNames[row.type],
        row.description,
        row.account.name,
        row.destination?.name ?? '',
        row.category?.name ?? '',
        reais(row.amount),
      ]
        .map(cell)
        .join(';'),
    )
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
