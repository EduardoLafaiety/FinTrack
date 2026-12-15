import { createHash, randomBytes } from 'node:crypto'
import type { User } from '../../shared/types.js'
import { defaultCategories } from '../catalog/defaults.js'
import { change, prisma } from '../db.js'
import { invalid, Problem } from '../errors.js'
import { createDemo, demoUser, isDemo } from './demo.js'
import { checkPassword, hashPassword } from './password.js'

const profile = { name: true, id: true, email: true } as const
export const sessionSeconds = 7 * 24 * 60 * 60
const digest = (token: string) => createHash('sha256').update(token).digest('hex')

export async function authenticate(token?: string) {
  if (token && /^[\da-f]{64}$/.test(token)) {
    const session = await prisma.session.findFirst({
      where: { hash: digest(token), expiresAt: { gt: new Date() } },
      select: { user: { select: { ...profile, passwordHash: true } }, hash: true },
    })
    if (session) {
      const { passwordHash, ...user } = session.user
      return { user: isDemo(passwordHash) ? demoUser(user) : user, hash: session.hash }
    }
  }
  throw new Problem(401, 'Entre para continuar.')
}

function newSession() {
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + sessionSeconds * 1000)
  return { token, data: { hash: digest(token), expiresAt } }
}

// O prefixo distingue o acesso da demonstração do identificador da sessão comum.
export async function enterDemo(space?: string) {
  const existing =
    space && /^[\da-f]{64}$/.test(space)
      ? await prisma.session.findFirst({
          where: { hash: digest('demo:' + space), expiresAt: { gt: new Date() } },
          select: { user: { select: { ...profile, passwordHash: true } } },
        })
      : null
  const { token, data } = newSession()
  return prisma.$transaction(async (db) => {
    if (existing && isDemo(existing.user.passwordHash)) {
      const user = demoUser(existing.user)
      await db.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } })
      await db.session.create({ data: { ...data, userId: user.id } })
      return { user, token }
    }
    const newSpace = randomBytes(32).toString('hex')
    const user = await createDemo(db, digest('demo:' + newSpace))
    await db.session.create({ data: { ...data, userId: user.id } })
    return { user, token, newSpace }
  })
}

export async function register(input: Omit<User, 'id'> & { password: string }) {
  const { token, data } = newSession()
  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      categories: { create: defaultCategories },
      sessions: { create: data },
    },
    select: profile,
  })
  return { user, token }
}

export async function login(email: string, password: string) {
  const current = await prisma.user.findUnique({ where: { email } })
  const denied = new Problem(401, 'E-mail ou senha inválidos.')
  if (!(await checkPassword(password, current?.passwordHash)) || !current) throw denied
  const { token, data } = newSession()
  return change(current.id, async (db) => {
    // Uma alteração de senha pode ter ocorrido durante o cálculo do hash.
    const user = await db.user.findFirst({
      where: { id: current.id, passwordHash: current.passwordHash, email },
      select: profile,
    })
    if (!user) throw denied
    await db.session.deleteMany({ where: { userId: current.id, expiresAt: { lte: new Date() } } })
    await db.session.create({ data: { ...data, userId: current.id } })
    return { user, token }
  })
}

export async function logout(userId: string, hash: string) {
  await prisma.session.deleteMany({ where: { hash, userId } })
}

export async function editProfile(user: User, data: Pick<User, 'name' | 'email'>) {
  const { id } = user
  if (user.demo) {
    if (data.email !== user.email) invalid('email', 'A demonstração usa um e-mail fictício fixo.')
    const updated = await prisma.user.update({ where: { id }, data: { name: data.name }, select: profile })
    return demoUser(updated)
  }
  return prisma.user.update({ where: { id }, data, select: profile })
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const current = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
  if (!(await checkPassword(currentPassword, current.passwordHash))) {
    invalid('currentPassword', 'Senha atual incorreta.')
  }
  const passwordHash = await hashPassword(newPassword)
  const { token, data } = newSession()
  return change(userId, async (db) => {
    const user = await db.user.update({
      where: { id: userId, passwordHash: current.passwordHash },
      data: { passwordHash },
      select: profile,
    })
    await db.session.deleteMany({ where: { userId } })
    await db.session.create({ data: { ...data, userId } })
    return { user, token }
  })
}
