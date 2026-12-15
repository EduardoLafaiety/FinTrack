import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

// 32 MiB por derivação. A versão no hash permite ajustar o custo no futuro.
const scheme = 'scrypt-v1'
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 }, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const hash = await derive(password, salt)
  return [scheme, salt, hash.toString('hex')].join('$')
}

export async function checkPassword(password: string, encoded?: string) {
  const [version, salt, stored] = encoded?.split('$') ?? []
  // O custo é o mesmo para um e-mail cadastrado ou desconhecido.
  const candidate = await derive(password, salt ?? 'unknown-user')
  return version === scheme && !!stored && timingSafeEqual(candidate, Buffer.from(stored, 'hex'))
}
