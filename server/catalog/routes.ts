import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { snapshot } from '../db.js'
import { listAccounts } from '../ledger/queries.js'
import { flow, id, money, monthQuery, name, routeId } from '../validation.js'
import { listCategories, saveAccount, saveCategory, deleteCategory } from './service.js'

const account = z.object({
  name,
  type: z.enum(['CHECKING', 'SAVINGS', 'CASH', 'INVESTMENT', 'OTHER']),
  initialBalance: money,
})
const category = z.object({
  name,
  type: flow,
  icon: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Ícone inválido.'),
  color: z.string().regex(/^#[\da-f]{6}$/i, 'Use uma cor hexadecimal, como #7754db.'),
})
const withArchive = { archived: z.boolean() }

export function catalogRoutes(app: FastifyInstance) {
  app.get('/accounts', (req) => {
    const { month } = monthQuery.partial().parse(req.query)
    return snapshot((db) => listAccounts(db, req.auth.user.id, month))
  })
  app.post('/accounts', (req) => saveAccount(req.auth.user.id, account.parse(req.body)))
  app.put('/accounts/:id', (req) =>
    saveAccount(req.auth.user.id, account.extend(withArchive).parse(req.body), routeId(req.params)),
  )

  app.delete('/categories/:id', (req) => {
    const { replacementId } = z.object({ replacementId: id.optional() }).parse(req.body ?? {})
    return deleteCategory(req.auth.user.id, routeId(req.params), replacementId)
  })
  app.get('/categories', (req) => listCategories(req.auth.user.id))
  app.post('/categories', (req) => saveCategory(req.auth.user.id, category.parse(req.body)))
  app.put('/categories/:id', (req) =>
    saveCategory(req.auth.user.id, category.extend(withArchive).parse(req.body), routeId(req.params)),
  )
}
