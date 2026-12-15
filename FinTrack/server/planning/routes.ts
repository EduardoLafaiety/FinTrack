import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { amount, day, description, effectiveDay, flow, id, monthQuery, routeId } from '../validation.js'
import { deleteBudget, listBudgets, saveBudget } from './budgets.js'
import { confirm, listRecurrences, saveRecurrence } from './recurrences.js'

const budget = monthQuery.extend({ categoryId: id, limit: amount })
const recurrence = z.object({
  type: flow,
  description,
  amount,
  accountId: id,
  categoryId: id,
  frequency: z.enum(['WEEKLY', 'MONTHLY', 'YEARLY']),
  nextDate: day,
})
const editRecurrence = recurrence.extend({ paused: z.boolean() })
const occurrence = (demo?: boolean) => z.object({ date: effectiveDay(demo) })

export function planningRoutes(app: FastifyInstance) {
  app.get('/budgets', (req) => listBudgets(req.auth.user.id, monthQuery.parse(req.query).month))
  app.post('/budgets', (req) => saveBudget(req.auth.user.id, budget.parse(req.body)))
  app.put('/budgets/:id', (req) => saveBudget(req.auth.user.id, budget.parse(req.body), routeId(req.params)))
  app.delete('/budgets/:id', (req) => deleteBudget(req.auth.user.id, routeId(req.params)))

  app.get('/recurrences', (req) => listRecurrences(req.auth.user.id))
  app.post('/recurrences', (req) => saveRecurrence(req.auth.user.id, recurrence.parse(req.body)))
  app.put('/recurrences/:id', (req) =>
    saveRecurrence(req.auth.user.id, editRecurrence.parse(req.body), routeId(req.params)),
  )
  app.post('/recurrences/:id/confirm', (req) =>
    confirm(req.auth.user.id, routeId(req.params), occurrence(req.auth.user.demo).parse(req.body).date),
  )
}
