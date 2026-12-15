import { Prisma } from '@prisma/client'
import { hashPassword } from '../server/auth/password.js'
import { today } from '../server/calendar.js'
import { defaultCategories } from '../server/catalog/defaults.js'
import { prisma } from '../server/db.js'

const userId = 'faca55a0-de00-4000-8000-000000000001'
const email = 'demo@fintrack.test'
const monthly = [
  { income: 980_000, expense: 740_000 },
  { income: 1_230_000, expense: 790_000 },
  { income: 890_000, expense: 620_000 },
  { income: 1_290_000, expense: 880_000 },
  { income: 1_075_000, expense: 690_000 },
  { income: 950_000, expense: 420_000 },
]

// UTC funciona apenas como base para somar dias ou meses no calendário civil.
const date = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day))

async function seed() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('A carga complementar de seis meses é exclusiva para desenvolvimento.')
  const existing = await prisma.user.findFirst({
    where: { OR: [{ id: userId }, { email }] },
    select: { id: true },
  })
  if (existing) {
    console.log('Perfil local já existente. Nenhum dado foi alterado.')
    return
  }
  const passwordHash = await hashPassword('FinTrack123!')
  const [year, month, day] = today().split('-').map(Number)
  const current = date(year, month, day)

  await prisma.$transaction(async (db) => {
    await db.user.create({ data: { id: userId, name: 'Marina Costa', email, passwordHash } })
    const categories = await db.category.createManyAndReturn({
      data: defaultCategories.map((category) => ({ ...category, userId })),
    })
    function categoryId(name: string) {
      const category = categories.find((item) => item.name === name)
      if (!category) throw new Error(`Categoria ausente na demonstração: ${name}`)
      return category.id
    }

    const bank = await db.account.create({
      data: { userId, name: 'Nubank', type: 'CHECKING', initialBalance: 145_000 },
    })
    const cash = await db.account.create({
      data: { userId, name: 'Carteira', type: 'CASH', initialBalance: 15_000 },
    })
    const inter = await db.account.create({
      data: { userId, name: 'Inter', type: 'CHECKING', initialBalance: 50_000 },
    })
    const entries: Prisma.EntryCreateManyInput[] = []
    const budgets: Prisma.BudgetCreateManyInput[] = []

    monthly.forEach(({ income, expense }, index) => {
      const period = month + index - monthly.length + 1
      const isCurrent = index === monthly.length - 1
      const end = isCurrent ? day : date(year, period + 1, 0).getUTCDate()

      // Distribui o histórico pelo mês até hoje, mesmo no dia 1º.
      function record(slot: number, entry: Omit<Prisma.EntryCreateManyInput, 'userId' | 'date'>) {
        const civil = date(year, period, 1 + Math.floor(((end - 1) * slot) / 30))
        entries.push({
          ...entry,
          userId,
          date: civil,
          createdAt: new Date(civil.getTime() + entries.length * 1000),
        })
      }
      function spend(
        slot: number,
        category: string,
        description: string,
        amount: number,
        accountId = bank.id,
      ) {
        record(slot, { type: 'EXPENSE', description, amount, accountId, categoryId: categoryId(category) })
      }

      record(0, {
        type: 'INCOME',
        description: 'Salário',
        amount: 780_000,
        accountId: bank.id,
        categoryId: categoryId('Salário'),
      })
      record(1, {
        type: 'TRANSFER',
        description: 'Saque',
        amount: 20_000,
        accountId: bank.id,
        destinationId: cash.id,
      })
      spend(2, 'Moradia', 'Aluguel', 145_000)
      spend(3, 'Transporte', 'Recarga de transporte', 10_000)
      spend(4, 'Alimentação', 'Feira livre', 16_270)
      spend(5, 'Transporte', 'Combustível', 21_000)
      spend(6, 'Moradia', 'Condomínio', 26_500)
      spend(7, 'Lazer', 'Cinema', 8_500, inter.id)
      spend(8, 'Alimentação', 'Almoço', 4_200, cash.id)
      spend(9, 'Saúde', 'Consulta', 15_000)
      spend(10, 'Alimentação', 'Cafeteria', 2_560, cash.id)
      spend(11, 'Alimentação', 'Jantar', 13_700)
      spend(12, 'Lazer', 'Teatro', 19_500, inter.id)
      spend(13, 'Moradia', 'Conta de luz', 8_500)
      spend(14, 'Transporte', 'Estacionamento', 4_530)
      spend(15, 'Alimentação', 'Açougue', 13_780)
      spend(16, 'Alimentação', 'Delivery', 8_760)
      spend(17, 'Saúde', 'Farmácia', 13_000)
      spend(18, 'Transporte', 'Posto de gasolina', 26_600)
      spend(19, 'Lazer', 'Livraria', 9_510)
      if (!isCurrent) {
        spend(20, 'Educação', 'Curso de idiomas', 55_000)
        spend(21, 'Alimentação', 'Compras do mês', 38_000)
        spend(22, 'Moradia', 'Serviços domésticos', 49_000)
        spend(23, 'Lazer', 'Viagem de fim de semana', 44_000)
        spend(24, 'Compras', 'Loja de departamentos', expense - 606_000)
      }
      spend(25, 'Alimentação', 'Padaria', 3_580, cash.id)
      spend(26, 'Lazer', 'Netflix', 4_490)
      record(28, {
        type: 'INCOME',
        description: 'Projeto freelance',
        amount: income - 780_000,
        accountId: inter.id,
        categoryId: categoryId('Freelance'),
      })
      spend(29, 'Transporte', 'Uber', 2_870, inter.id)
      spend(30, 'Alimentação', 'Supermercado', 42_150)

      const limits = { Alimentação: 150_000, Transporte: 65_000, Lazer: 40_000, Moradia: 230_000 }
      for (const [category, limit] of Object.entries(limits)) {
        budgets.push({
          userId,
          categoryId: categoryId(category),
          month: date(year, period, 1).toISOString().slice(0, 7),
          limit,
        })
      }
    })
    await db.entry.createMany({ data: entries })
    await db.budget.createMany({ data: budgets })
    const recurring: Prisma.RecurrenceCreateManyInput[] = []
    function schedule(
      category: string,
      description: string,
      amount: number,
      frequency: Prisma.RecurrenceCreateManyInput['frequency'],
      nextDate: Date,
      paused = false,
    ) {
      recurring.push({
        userId,
        description,
        frequency,
        amount,
        accountId: bank.id,
        categoryId: categoryId(category),
        type: category === 'Salário' ? 'INCOME' : 'EXPENSE',
        nextDate,
        referenceDate: nextDate,
        paused,
      })
    }
    schedule('Moradia', 'Plano de internet', 9_990, 'MONTHLY', current)
    schedule('Saúde', 'Aula de pilates', 8_000, 'WEEKLY', date(year, month, day + 2))
    schedule('Moradia', 'Seguro residencial', 37_500, 'YEARLY', date(year, month, day + 6))
    schedule('Salário', 'Salário', 780_000, 'MONTHLY', date(year, month + 1, 5))
    schedule('Lazer', 'Assinatura de música', 2_190, 'MONTHLY', date(year, month, day + 4), true)
    await db.recurrence.createMany({ data: recurring })
  })

  console.log(`Carga complementar pronta para ${email}. Seis meses de histórico até ${today()}.`)
}

try {
  await seed()
} finally {
  await prisma.$disconnect()
}
