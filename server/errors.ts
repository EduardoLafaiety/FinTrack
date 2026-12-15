import { Prisma } from '@prisma/client'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

export class Problem extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message)
  }
}

export function invalid(field: string, message: string): never {
  throw new Problem(400, message, { [field]: message })
}

export function required<T>(record: T | null, field?: string): T {
  const message = 'Registro não encontrado.'
  if (!record) throw new Problem(404, message, field ? { [field]: message } : undefined)
  return record
}

function duplicate(target: unknown) {
  if (Array.isArray(target) && target.includes('email')) {
    return { email: 'Já existe um cadastro com este e-mail.' }
  }
  if (Array.isArray(target) && target.includes('categoryId')) {
    return { categoryId: 'Já existe um limite para esta categoria neste mês.' }
  }
  return { name: 'Este nome já está em uso. Confira também os itens arquivados.' }
}

export function configureErrors(app: FastifyInstance) {
  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    if (error instanceof Problem) {
      return reply.code(error.status).send({ message: error.message, fields: error.fields })
    }
    if (error instanceof z.ZodError) {
      const fields: Record<string, string> = {}
      for (const issue of error.issues) {
        const field = issue.path[0]
        if (typeof field === 'string') fields[field] ??= issue.message
      }
      return reply.code(400).send({ message: 'Confira os dados informados.', fields })
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        const fields = duplicate(error.meta?.target)
        return reply.code(409).send({ message: Object.values(fields)[0], fields })
      }
      if (error.code === 'P2025') return reply.code(404).send({ message: 'Registro não encontrado.' })
    }
    if (error.statusCode === 429) {
      return reply.code(429).send({ message: 'Muitas tentativas. Aguarde um minuto e tente novamente.' })
    }
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send({ message: 'Requisição inválida.' })
    }
    // O texto original dos erros do ORM pode conter parâmetros e valores.
    request.log.error(
      {
        code: error.code,
        name: error.name,
        route: request.routeOptions.url,
        method: request.method,
      },
      'Falha ao atender solicitação',
    )
    return reply.code(500).send({ message: 'Não foi possível concluir a operação. Tente novamente.' })
  })
}
