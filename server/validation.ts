import { z } from 'zod'
import { demoDay } from './auth/demo.js'
import { today } from './calendar.js'

z.config(z.locales.pt())

export const id = z.uuid('Identificador inválido.').toLowerCase()
export const routeId = (params: unknown) => z.object({ id }).parse(params).id
export const name = z.string().trim().min(1, 'Informe um nome.').max(60)
export const flow = z.enum(['INCOME', 'EXPENSE'])
export const kind = z.enum(['INCOME', 'EXPENSE', 'TRANSFER'])
export const description = z.string().trim().min(1, 'Informe uma descrição.').max(160)
export const money = z.int('Informe centavos inteiros.').min(-99_999_999_999).max(99_999_999_999)
export const amount = money.positive('O valor precisa ser maior que zero.')
export const day = z.iso
  .date('Use uma data válida no formato AAAA-MM-DD.')
  .refine((value) => value >= '0002' && value < '9999', 'Ano fora do intervalo aceito.')
export const effectiveDay = (demo?: boolean) =>
  day.refine(
    (value) => value <= (demo ? demoDay : today()),
    'Use hoje ou uma data anterior. Para previsões, cadastre uma recorrência.',
  )
export const monthQuery = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use AAAA-MM.')
    .refine((value) => value >= '0002' && value < '9999', 'Ano fora do intervalo aceito.'),
})
