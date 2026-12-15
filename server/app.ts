import { resolve } from 'node:path'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance, LogController } from 'fastify'
import { accessRoutes, profileRoutes, requireSession } from './auth/routes.js'
import { catalogRoutes } from './catalog/routes.js'
import { configureErrors, Problem } from './errors.js'
import { ledgerRoutes } from './ledger/routes.js'
import { planningRoutes } from './planning/routes.js'

async function api(routes: FastifyInstance) {
  const origin = process.env.APP_ORIGIN || 'http://localhost:5173'
  routes.addHook('onRequest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    if (req.method === 'GET' || req.method === 'HEAD') return
    if (
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      throw new Problem(403, 'Origem da solicitação não permitida.')
    }
  })
  accessRoutes(routes)
  await routes.register(async (privateRoutes) => {
    privateRoutes.decorateRequest('auth')
    privateRoutes.addHook('onRequest', requireSession)
    profileRoutes(privateRoutes)
    catalogRoutes(privateRoutes)
    ledgerRoutes(privateRoutes)
    planningRoutes(privateRoutes)
  })
}

export async function buildApp() {
  const production = process.env.NODE_ENV === 'production'
  if (production && !process.env.APP_ORIGIN) throw new Error('Defina APP_ORIGIN em produção.')
  const app = Fastify({
    logger: { level: 'warn' },
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 32 * 1024,
  })
  configureErrors(app)
  await app.register(helmet, { contentSecurityPolicy: production ? undefined : false })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })
  await app.register(api, { prefix: '/api' })

  if (production) {
    await app.register(fastifyStatic, { root: resolve('dist/client'), wildcard: false })
  }
  app.setNotFoundHandler((req, reply) => {
    if (
      production &&
      req.method === 'GET' &&
      !req.url.startsWith('/api') &&
      req.headers.accept?.includes('text/html')
    ) {
      return reply.sendFile('index.html')
    }
    return reply.code(404).send({ message: 'Rota não encontrada.' })
  })
  await app.ready()
  return app
}
