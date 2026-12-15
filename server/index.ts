import { buildApp } from './app.js'
import { prisma } from './db.js'

const app = await buildApp()
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || '3001')

async function shutdown() {
  await app.close()
  await prisma.$disconnect()
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, shutdown)
}

try {
  await prisma.$connect()
  await app.listen({ host, port })
  console.log(`FinTrack em http://${host}:${port}`)
} catch (error) {
  app.log.error(
    { name: error instanceof Error ? error.name : 'Error' },
    'Falha ao iniciar a API. Confira a porta e o banco de dados.',
  )
  await shutdown()
  process.exitCode = 1
}
