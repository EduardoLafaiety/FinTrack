import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { snapshot } from '../db.js'
import { amount, day, effectiveDay, id, kind, monthQuery, routeId } from '../validation.js'
import { exportHistory } from './csv.js'
import { findEntry, history, summary } from './queries.js'
import { deleteEntry, saveEntry } from './service.js'

const entry = (demo?: boolean) =>
  z.object({
    type: kind,
    description: z
      .string()
      .trim()
      .max(160)
      .nullish()
      .transform((value) => value ?? ''),
    date: effectiveDay(demo),
    amount,
    accountId: id,
    destinationId: id.nullish().transform((value) => value ?? null),
    categoryId: id.nullish().transform((value) => value ?? null),
  })

const filter = z
  .object({
    from: day.optional(),
    to: day.optional(),
    type: kind.optional(),
    categoryId: id.optional(),
    accountId: id.optional(),
    search: z.string().trim().max(160).optional(),
    page: z.coerce.number().int().min(1).max(10_000_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(10),
  })
  .refine((data) => !data.from || !data.to || data.from <= data.to, {
    path: ['to'],
    message: 'A data final não pode preceder a inicial.',
  })

export function ledgerRoutes(app: FastifyInstance) {
  app.get('/summary', (req) => {
    const { month, accountId } = monthQuery.extend({ accountId: id.optional() }).parse(req.query)
    return snapshot((db) => summary(db, req.auth.user.id, month, accountId))
  })
  app.get('/transactions', (req) => {
    const query = filter.parse(req.query)
    return snapshot((db) => history(db, req.auth.user.id, query))
  })
  app.get('/transactions/export', async (req, reply) => {
    const query = filter.parse(req.query)
    const csv = await snapshot((db) => exportHistory(db, req.auth.user.id, query))
    return reply
      .header('Content-Disposition', 'attachment; filename="fintrack.csv"')
      .type('text/csv; charset=utf-8')
      .send(csv)
  })
  app.get('/transactions/:id', (req) => findEntry(req.auth.user.id, routeId(req.params)))
  app.post('/transactions', (req) => saveEntry(req.auth.user.id, entry(req.auth.user.demo).parse(req.body)))
  app.put('/transactions/:id', (req) =>
    saveEntry(req.auth.user.id, entry(req.auth.user.demo).parse(req.body), routeId(req.params)),
  )
  app.delete('/transactions/:id', (req) => deleteEntry(req.auth.user.id, routeId(req.params)))
}
