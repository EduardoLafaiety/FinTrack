import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { User } from '../../shared/types.js'
import { demoSeconds, resetDemo } from './demo.js'
import { Problem } from '../errors.js'
import { name } from '../validation.js'
import {
  authenticate,
  changePassword,
  editProfile,
  enterDemo,
  login,
  logout,
  register,
  sessionSeconds,
} from './service.js'

declare module 'fastify' {
  interface FastifyRequest {
    auth: { user: User; hash: string }
  }
}

const cookie = 'ft_session'
const limited = { config: { rateLimit: { max: 12, timeWindow: '1 minute' } } }
const profile = z.object({
  name,
  email: z.string().trim().toLowerCase().max(254).pipe(z.email('E-mail inválido.')),
})
const password = z.string().min(8, 'Use ao menos 8 caracteres.').max(128)
const loginBody = profile.omit({ name: true }).extend({ password })
const createBody = profile.extend({ password })
const passwordBody = z.object({ currentPassword: password, newPassword: password })

function signIn(reply: FastifyReply, result: { user: User; token: string }) {
  reply.setCookie(cookie, result.token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: sessionSeconds,
  })
  return result.user
}

export function accessRoutes(app: FastifyInstance) {
  app.post('/auth/demo', limited, async (req, reply) => {
    const result = await enterDemo(req.cookies.ft_demo)
    if (result.newSpace)
      reply.setCookie('ft_demo', result.newSpace, {
        path: '/api/auth/demo',
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: demoSeconds,
      })
    return signIn(reply, result)
  })
  app.post('/auth/register', limited, async (req, reply) =>
    signIn(reply, await register(createBody.parse(req.body))),
  )

  app.post('/auth/login', limited, async (req, reply) => {
    const { email, password } = loginBody.parse(req.body)
    return signIn(reply, await login(email, password))
  })
}

export async function requireSession(request: FastifyRequest) {
  request.auth = await authenticate(request.cookies[cookie])
}

export function profileRoutes(app: FastifyInstance) {
  app.post('/auth/demo/reset', limited, async (req) => resetDemo(req.auth.user))
  app.get('/auth/me', async (req) => req.auth.user)
  app.post('/auth/logout', async (req, reply) => {
    await logout(req.auth.user.id, req.auth.hash)
    reply.clearCookie(cookie, { path: '/' })
    return { ok: true }
  })
  app.put('/profile', async (req) => editProfile(req.auth.user, profile.parse(req.body)))
  app.put('/password', limited, async (req, reply) => {
    if (req.auth.user.demo) throw new Problem(403, 'A demonstração não utiliza senha.')
    const { currentPassword, newPassword } = passwordBody.parse(req.body)
    return signIn(reply, await changePassword(req.auth.user.id, currentPassword, newPassword))
  })
}
