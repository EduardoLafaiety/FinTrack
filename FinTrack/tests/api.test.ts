import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test, type TestContext } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../server/app.js'
import { prisma } from '../server/db.js'
import type {
  Account,
  ApiError,
  Budget,
  Category,
  HistoryResult,
  Recurrence,
  Summary,
  User,
} from '../shared/types.js'

let app: FastifyInstance
before(async () => {
  app = await buildApp()
  await app.ready()
})
after(async () => {
  await app?.close()
  await prisma.$disconnect()
})

const password = 'Entrada!1234'
const date = '2024-01-31'
const month = date.slice(0, 7)
let clientNumber = 0

// Cada cliente tem IP e cookie próprios. O limite de tentativas de login
// permanece ativo nos testes, sem interferir nas demais contas.
class Client {
  private readonly remoteAddress = `127.0.0.${++clientNumber}`
  cookie = ''

  async send(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, status = 200) {
    const response = await app.inject({
      method,
      url: '/api' + path,
      payload,
      remoteAddress: this.remoteAddress,
      headers: this.cookie ? { cookie: this.cookie } : {},
    })
    assert.equal(response.statusCode, status, `${method} ${path} → ${response.statusCode} ${response.body}`)
    const session = response.cookies.find((cookie) => cookie.name === 'ft_session')
    if (session) this.cookie = session.name + '=' + session.value
    return response
  }

  async get<T>(path: string): Promise<T> {
    return (await this.send('GET', path)).json<T>()
  }

  async create(path: string, payload: object) {
    const { id } = (await this.send('POST', path, payload)).json<{ id: string }>()
    assert.ok(id)
    return id
  }

  summary(period = month) {
    return this.get<Summary>('/summary?month=' + period)
  }
  budgets(period = month) {
    return this.get<Budget[]>('/budgets?month=' + period)
  }
  history(query = '') {
    return this.get<HistoryResult>('/transactions?' + query)
  }
  account(name: string, initialBalance = 0) {
    return this.create('/accounts', { name, type: 'CHECKING', initialBalance })
  }
}

async function register(t: TestContext) {
  const client = new Client()
  const email = `${randomUUID()}@example.test`
  const response = await client.send('POST', '/auth/register', { name: 'Pessoa de teste', email, password })
  const user = response.json<User>()
  assert.ok(user.id)
  t.after(async () => {
    await prisma.user.deleteMany({ where: { id: user.id } })
  })
  assert.ok(client.cookie)
  const categories = await client.get<Category[]>('/categories')
  const income = categories.find((category) => category.type === 'INCOME')
  const [expense, another] = categories.filter((category) => category.type === 'EXPENSE')
  assert.ok(income && expense && another)
  return { client, user, income, expense, another }
}

test('restaura sessão, edita perfil, substitui senha e invalida o cookie após logout', async (t) => {
  const { client, user } = await register(t)
  const restored = new Client()
  restored.cookie = client.cookie
  assert.deepEqual(await restored.get<User>('/auth/me'), user)
  assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'name'])

  const updated = { name: 'Ana Silva', email: `${randomUUID()}@example.test` }
  await restored.send('PUT', '/profile', updated)
  assert.deepEqual(await client.get<User>('/auth/me'), { ...updated, id: user.id })
  const newPassword = 'Nova!Senha42'
  await client.send('PUT', '/password', { currentPassword: password, newPassword })
  assert.notEqual(client.cookie, restored.cookie)
  await restored.send('GET', '/auth/me', undefined, 401)
  assert.equal((await client.get<User>('/auth/me')).id, user.id)
  const expiredCookie = client.cookie
  await client.send('POST', '/auth/logout')
  restored.cookie = expiredCookie
  await restored.send('GET', '/auth/me', undefined, 401)
  await client.send('POST', '/auth/login', { email: updated.email, password }, 401)
  await client.send('POST', '/auth/login', { email: updated.email, password: newPassword })
  assert.equal((await client.get<User>('/auth/me')).id, user.id)
})

test('limite de tentativas de login se aplica por IP antes da validação', async () => {
  const client = new Client()
  for (let n = 0; n < 12; n++) {
    await client.send('POST', '/auth/login', {}, 400)
  }
  await client.send('POST', '/auth/login', {}, 429)
  await new Client().send('POST', '/auth/login', {}, 400)
})

test('cookie de sessão exige a origem esperada ao gravar e expira no servidor', async (t) => {
  const { client, user } = await register(t)
  const denied = await app.inject({
    method: 'POST',
    url: '/api/accounts',
    headers: { cookie: client.cookie, origin: 'https://outro.example.test' },
    payload: { type: 'CASH', name: 'Carteira', initialBalance: 100 },
  })
  assert.equal(denied.statusCode, 403)
  assert.deepEqual(await client.get<Account[]>('/accounts'), [])
  await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } })
  await client.send('GET', '/auth/me', undefined, 401)
})

test('cenário de aceitação preserva patrimônio, totais e orçamento ao mover dinheiro', async (t) => {
  const { client, income, expense } = await register(t)
  const first = await client.account('Conta principal', 100_000)
  const second = await client.account('Poupança', 20_000)

  async function check(a: number, b: number, earned: number, spent: number) {
    const accounts = await client.get<Account[]>('/accounts')
    assert.equal(accounts.find((item) => item.id === first)?.balance, a)
    assert.equal(accounts.find((item) => item.id === second)?.balance, b)
    const summary = await client.summary()
    assert.equal(summary.balance, a + b)
    assert.equal(summary.income, earned)
    assert.equal(summary.expense, spent)
    assert.deepEqual(summary.monthly.at(-1), { month, income: earned, expense: spent })
    const history = await client.history()
    assert.equal(history.income, earned)
    assert.equal(history.expense, spent)
    if (spent) {
      const [budget] = await client.budgets()
      assert.equal(budget.spent, spent)
      assert.equal(budget.limit - budget.spent, 20_000 - spent)
      assert.deepEqual(summary.spending, [{ categoryId: expense.id, amount: spent }])
    }
  }

  await check(100_000, 20_000, 0, 0)
  await client.create('/transactions', {
    type: 'INCOME',
    date,
    accountId: first,
    categoryId: income.id,
    description: 'Pagamento',
    amount: 50_000,
  })
  const purchase = {
    type: 'EXPENSE',
    date,
    accountId: first,
    categoryId: expense.id,
    description: 'Compra',
    amount: 15_000,
  }
  const expenseId = await client.create('/transactions', purchase)
  await client.create('/budgets', { month, categoryId: expense.id, limit: 20_000 })
  await check(135_000, 20_000, 50_000, 15_000)

  const transfer = { type: 'TRANSFER', date, accountId: first, destinationId: second, amount: 10_000 }
  const transferId = await client.create('/transactions', transfer)
  await check(125_000, 30_000, 50_000, 15_000)
  assert.equal((await client.history()).total, 3)
  for (const id of [first, second]) {
    const statement = await client.history(`accountId=${id}&type=TRANSFER`)
    assert.equal(statement.total, 1)
    assert.equal(statement.items[0].accountId, first)
    assert.equal(statement.items[0].destinationId, second)
    assert.equal(statement.items[0].id, transferId)
  }
  await client.send('PUT', '/transactions/' + expenseId, { ...purchase, amount: 22_000 })
  await check(118_000, 30_000, 50_000, 22_000)
  await client.send('PUT', '/transactions/' + transferId, {
    ...transfer,
    amount: 4_000,
    accountId: second,
    destinationId: first,
  })
  await check(132_000, 16_000, 50_000, 22_000)
  await client.send('DELETE', '/transactions/' + transferId)
  await check(128_000, 20_000, 50_000, 22_000)
})

test('mover despesa entre meses e categorias atualiza ambos os orçamentos e respeita o dia civil', async (t) => {
  const { client, expense, another, income } = await register(t)
  const accountId = await client.account('Carteira')
  const january = { categoryId: expense.id, month, limit: 1_000 }
  const february = { categoryId: another.id, month: '2024-02', limit: 1_000 }
  await client.create('/budgets', january)
  await client.create('/budgets', february)
  await client.send('POST', '/budgets', january, 409)
  await client.send('POST', '/budgets', { ...january, categoryId: income.id }, 400)
  await client.send('POST', '/budgets', { ...january, limit: 0 }, 400)

  const purchase = {
    type: 'EXPENSE',
    date,
    description: 'Livro',
    amount: 1_000,
    accountId,
    categoryId: expense.id,
  }
  const id = await client.create('/transactions', purchase)
  const [reached] = await client.budgets()
  assert.equal(reached.spent, reached.limit)
  assert.equal((await client.summary()).balance, -1_000)
  await client.send('PUT', '/transactions/' + id, { ...purchase, date: '2024-02-01', categoryId: another.id })
  assert.equal((await client.budgets())[0].spent, 0)
  assert.equal((await client.budgets(february.month))[0].spent, 1_000)
  const previous = await client.summary()
  assert.equal(previous.balance, 0)
  assert.equal((await client.summary(february.month)).balance, -1_000)
  assert.equal(previous.expense, 0)
  assert.equal(previous.recent.length, 0)
  const filtered = await client.history('from=2024-02-01&to=2024-02-01')
  assert.equal(filtered.items[0].date, '2024-02-01')
  assert.equal(filtered.expense, 1_000)
  await client.send('DELETE', '/transactions/' + id)
  assert.equal((await client.budgets(february.month))[0].spent, 0)
  assert.equal((await client.summary()).balance, 0)
})

test('recusa valores inválidos, categorias incompatíveis, datas futuras e transferências internas à mesma conta', async (t) => {
  const { client, income, expense } = await register(t)
  const accountId = await client.account('Corrente', -50)
  const valid = { type: 'EXPENSE', description: 'Compra', date, accountId, categoryId: expense.id, amount: 1 }
  const cases = [
    { amount: 0 },
    { amount: -1 },
    { amount: 0.01 },
    { amount: '1500' },
    { description: ' ' },
    { categoryId: income.id },
    { categoryId: null },
    { date: '2099-12-31' },
    { date: '2023-02-29' },
  ]
  for (const change of cases) {
    const response = await client.send('POST', '/transactions', { ...valid, ...change }, 400)
    const error = response.json<ApiError>()
    assert.ok(error.message)
    assert.ok(error.fields?.[Object.keys(change)[0]])
  }
  await client.send(
    'POST',
    '/transactions',
    {
      date,
      accountId,
      destinationId: accountId,
      type: 'TRANSFER',
      amount: 1,
    },
    400,
  )
  assert.equal((await client.summary()).balance, -50)
  assert.equal((await client.history()).total, 0)
})

test('orçamentos concorrentes para a mesma categoria e mês criam um único limite', async (t) => {
  const { client, expense } = await register(t)
  const save = (limit: number) =>
    app.inject({
      method: 'POST',
      url: '/api/budgets',
      headers: { cookie: client.cookie },
      payload: { month, categoryId: expense.id, limit },
    })
  const answers = await Promise.all([save(8_000), save(10_000)])
  assert.deepEqual(answers.map((entry) => entry.statusCode).sort(), [200, 409])
  const budgets = await client.budgets()
  assert.equal(budgets.length, 1)
  assert.ok([8_000, 10_000].includes(budgets[0].limit))
})

test('arquivamento conserva extrato e patrimônio, mas impede novos vínculos', async (t) => {
  const { client, expense } = await register(t)
  const accountId = await client.account('Banco', 1_000)
  const other = await client.account('Ativa')
  const custom = { type: 'EXPENSE', name: 'Café', color: '#7754db', icon: 'shopping-cart' }
  const categoryId = await client.create('/categories', custom)
  const purchase = { type: 'EXPENSE', description: 'Expresso', date, accountId, categoryId, amount: 800 }
  await client.create('/transactions', purchase)
  await client.send('PUT', '/accounts/' + accountId, {
    type: 'CHECKING',
    name: 'Antiga',
    initialBalance: 1_000,
    archived: true,
  })
  await client.send('PUT', '/categories/' + categoryId, { ...custom, archived: true })

  const accounts = await client.get<Account[]>('/accounts')
  const archived = accounts.find((account) => account.id === accountId)
  assert.equal(archived?.archived, true)
  assert.equal(archived.name, 'Antiga')
  assert.equal(archived.balance, 200)
  assert.equal((await client.summary()).balance, 200)
  const history = await client.history(`accountId=${accountId}&categoryId=${categoryId}`)
  assert.equal(history.total, 1)
  assert.equal(history.items[0].description, 'Expresso')
  await client.send('POST', '/transactions', { ...purchase, accountId: other }, 400)
  await client.send('POST', '/transactions', { ...purchase, categoryId: expense.id }, 400)
  await client.send(
    'POST',
    '/transactions',
    {
      type: 'TRANSFER',
      date,
      amount: 100,
      accountId: other,
      destinationId: accountId,
    },
    400,
  )
})

test('confirmação simultânea e reenvio produzem uma única despesa e preservam a âncora após edição', async (t) => {
  const { client, expense } = await register(t)
  const accountId = await client.account('Corrente')
  const plan = {
    categoryId: expense.id,
    type: 'EXPENSE',
    nextDate: date,
    accountId,
    description: 'Mensalidade',
    amount: 2_000,
    frequency: 'MONTHLY',
  }
  await client.create('/budgets', { month, categoryId: expense.id, limit: 5_000 })
  const id = await client.create('/recurrences', plan)
  const path = '/recurrences/' + id
  const confirm = () => client.create(path + '/confirm', { date })
  assert.equal((await client.summary()).balance, 0)
  assert.equal((await client.budgets())[0].spent, 0)
  const [first, second] = await Promise.all([confirm(), confirm()])
  assert.equal(second, first)
  assert.equal(await confirm(), first)
  assert.equal((await client.history()).total, 1)
  assert.equal((await client.budgets())[0].spent, 2_000)
  assert.equal((await client.summary()).balance, -2_000)

  const next = () => client.get<Recurrence[]>('/recurrences').then(([item]) => item.nextDate)
  assert.equal(await next(), '2024-02-29')
  const edited = { ...plan, nextDate: '2024-02-29', amount: 2_200, description: 'Mensalidade reajustada' }
  await client.send('PUT', path, { ...edited, paused: true })
  await client.send('POST', path + '/confirm', { date: edited.nextDate }, 409)
  await client.send('PUT', path, { ...edited, paused: false })
  await client.create(path + '/confirm', { date: edited.nextDate })
  assert.equal(await next(), '2024-03-31')
  const history = await client.history()
  assert.equal(history.total, 2)
  assert.equal(history.expense, 4_200)
  assert.equal(history.items[1].description, plan.description)
  assert.equal(history.items[1].amount, plan.amount)
  assert.equal(history.items[0].description, edited.description)
  assert.equal(history.items[0].amount, edited.amount)

  // Excluir o lançamento não deve permitir que uma tentativa atrasada o recrie.
  await client.send('DELETE', '/transactions/' + first)
  await client.send('POST', path + '/confirm', { date }, 409)
  assert.equal((await client.history()).total, 1)
  assert.equal((await client.budgets())[0].spent, 0)
})

test('receita prevista para o futuro não entra no saldo ou nos totais', async (t) => {
  const { client, income } = await register(t)
  const accountId = await client.account('Corrente')
  const plan = {
    categoryId: income.id,
    type: 'INCOME',
    nextDate: '2099-01-01',
    accountId,
    description: 'A receber',
    amount: 3_000,
    frequency: 'YEARLY',
  }
  const id = await client.create('/recurrences', plan)
  await client.send('POST', '/recurrences/' + id + '/confirm', { date: plan.nextDate }, 400)
  assert.equal((await client.summary('2099-01')).income, 0)
  assert.equal((await client.summary()).balance, 0)
  assert.equal((await client.history()).total, 0)
})

test('CSV e histórico aplicam juntos busca, datas, conta, tipo e categoria, inclusive fora da página atual', async (t) => {
  const { client, expense, another, income } = await register(t)
  const accountId = await client.account('Conta principal')
  const other = await client.account('Conta secundária')
  const base = { type: 'EXPENSE', date, accountId, categoryId: expense.id, amount: 1_234 }
  const expected = Array.from({ length: 13 }, (_, index) => `Mercado local ${index + 1}`)
  for (const description of expected) await client.create('/transactions', { ...base, description })
  for (const except of [
    { date: '2024-02-01' },
    { date: '2024-01-30' },
    { accountId: other },
    { categoryId: another.id },
    { type: 'INCOME', categoryId: income.id },
    { description: 'Padaria' },
  ]) {
    await client.create('/transactions', { ...base, description: 'Mercado fora da seleção', ...except })
  }
  const query = new URLSearchParams({
    from: date,
    to: date,
    type: 'EXPENSE',
    accountId,
    categoryId: expense.id,
    search: 'mERCado',
  })
  const page = await client.history(query + '&page=2&pageSize=10')
  assert.equal(page.total, 13)
  assert.equal(page.items.length, 3)
  assert.equal(page.expense, 13 * base.amount)
  assert.equal(page.income, 0)
  const response = await client.send('GET', '/transactions/export?' + query)
  assert.match(String(response.headers['content-type']), /^text\/csv/)
  const [header, ...rows] = response.body.trim().split(/\r?\n/)
  assert.equal(header, 'Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)')
  assert.equal(rows.length, expected.length)
  const names = rows.map((line) => {
    const columns = line.split(';')
    assert.equal(columns[0], date)
    assert.equal(columns[1], 'Despesa')
    assert.equal(columns[3], 'Conta principal')
    assert.equal(columns[5], expense.name)
    assert.equal(columns[6], '12,34')
    return columns[2]
  })
  assert.deepEqual(names.sort(), expected.sort())

  const quoted = '=teste; "especial"'
  await client.create('/transactions', { ...base, description: quoted })
  const escaped = await client.send('GET', '/transactions/export?search=especial')
  assert.ok(escaped.body.includes(`"'=teste; ""especial"""`))
})

test('isolamento entre usuários protege as entidades e as referências recebidas no corpo da requisição', async (t) => {
  const { client: owner, expense: category } = await register(t)
  const { client: stranger, expense: ownCategory } = await register(t)
  const target = await owner.account('Conta reservada', 10_000)
  const ownAccount = await stranger.account('Conta privada')
  const transfer = { type: 'TRANSFER', date, accountId: ownAccount, destinationId: target, amount: 5_000 }
  const purchase = {
    type: 'EXPENSE',
    date,
    accountId: target,
    categoryId: category.id,
    amount: 1_000,
    description: 'Compra confidencial',
  }
  const transaction = await owner.create('/transactions', purchase)
  const budget = await owner.create('/budgets', { month, categoryId: category.id, limit: 2_000 })
  const plan = {
    type: 'EXPENSE',
    nextDate: date,
    accountId: target,
    categoryId: category.id,
    description: 'Plano privado',
    amount: 1_200,
    frequency: 'WEEKLY',
  }
  const recurrence = await owner.create('/recurrences', plan)
  const foreignRecurrence = '/recurrences/' + recurrence
  const ownRefs = { accountId: ownAccount, categoryId: ownCategory.id }

  const guest = new Client()
  for (const path of [
    '/accounts',
    '/transactions',
    '/transactions/export',
    '/categories',
    '/recurrences',
    '/budgets?month=' + month,
    '/summary?month=' + month,
  ]) {
    await guest.send('GET', path, undefined, 401)
  }

  await stranger.send(
    'PUT',
    '/accounts/' + target,
    { name: 'Nome novo', type: 'CASH', initialBalance: 0, archived: false },
    404,
  )
  await stranger.send(
    'PUT',
    '/categories/' + category.id,
    {
      name: 'Despesas',
      type: 'EXPENSE',
      icon: 'car',
      color: '#123456',
      archived: false,
    },
    404,
  )
  await stranger.send('PUT', '/transactions/' + transaction, { ...purchase, ...ownRefs }, 404)
  await stranger.send('DELETE', '/transactions/' + transaction, undefined, 404)
  await stranger.send('DELETE', '/budgets/' + budget, undefined, 404)
  await stranger.send('PUT', foreignRecurrence, { ...plan, ...ownRefs, paused: true }, 404)
  await stranger.send('POST', foreignRecurrence + '/confirm', { date }, 404)
  await stranger.send('POST', '/transactions', transfer, 404)
  await stranger.send('POST', '/transactions', { ...purchase, accountId: ownAccount }, 404)
  await stranger.send('POST', '/transactions', { ...purchase, categoryId: ownCategory.id }, 404)
  await stranger.send('POST', '/budgets', { month, categoryId: category.id, limit: 1_000 }, 404)
  await stranger.send('POST', '/recurrences', { ...plan, accountId: ownAccount }, 404)
  await stranger.send('POST', '/recurrences', { ...plan, categoryId: ownCategory.id }, 404)
  for (const path of ['/transactions', '/transactions/export']) {
    await stranger.send('GET', path + '?accountId=' + target, undefined, 404)
    await stranger.send('GET', path + '?categoryId=' + category.id, undefined, 404)
  }

  assert.equal((await stranger.history()).total, 0)
  assert.equal((await stranger.summary()).balance, 0)
  assert.equal((await stranger.budgets()).length, 0)
  assert.equal((await stranger.get<Recurrence[]>('/recurrences')).length, 0)
  assert.equal((await owner.summary()).balance, 9_000)
  const csv = await stranger.send('GET', '/transactions/export')
  assert.doesNotMatch(csv.body, /confidencial|reservada/i)
})

const demoMonth = '2026-12'

async function openDemo(t: TestContext) {
  const client = new Client()
  const opened = await client.send('POST', '/auth/demo')
  const user = opened.json<User>()
  t.after(async () => {
    await prisma.user.deleteMany({ where: { id: user.id } })
  })
  const space = opened.cookies.find((c) => c.name === 'ft_demo')
  assert.ok(space?.httpOnly)
  assert.equal(space.path, '/api/auth/demo')
  assert.deepEqual(Object.keys(user).sort(), ['demo', 'email', 'id', 'name'])
  assert.equal(user.name, 'Ana Lima')
  assert.equal(user.demo, true)
  assert.deepEqual(await client.get<User>('/auth/me'), user)
  return { client, user, space: 'ft_demo=' + space.value }
}

test('demo importa seis lançamentos uma vez por navegador e restaura somente a base solicitada', async (t) => {
  const { client, user, space } = await openDemo(t)
  const { client: other, user: second } = await openDemo(t)
  const { client: personal } = await register(t)
  assert.notEqual(second.id, user.id)
  const accounts = await client.get<Account[]>('/accounts?month=' + demoMonth)
  assert.deepEqual(
    accounts.map((a) => [a.name, a.balance]),
    [
      ['Conta principal', 442000],
      ['Reserva', 400000],
    ],
  )
  const summary = await client.summary(demoMonth)
  assert.equal(summary.balance, 842000)
  assert.equal(summary.income, 640000)
  assert.equal(summary.expense, 198000)
  assert.equal(summary.income - summary.expense, 442000)
  assert.deepEqual(
    summary.daily.map((p) => [p.date.slice(-2), p.balance]),
    [
      ['01', 400000],
      ['02', 960000],
      ['04', 830000],
      ['06', 782000],
      ['08', 782000],
      ['10', 862000],
      ['12', 842000],
    ],
  )
  assert.equal((await client.history()).total, 6)
  const [budget] = await client.budgets(demoMonth)
  assert.equal(budget.limit, 60000)
  assert.equal(budget.spent, 48000)
  const addition = {
    accountId: accounts[0].id,
    categoryId: budget.categoryId,
    amount: 15000,
    date: '2026-12-14',
    type: 'EXPENSE',
    description: 'Feira',
  }
  await client.send('POST', '/transactions', { ...addition, date: '2026-12-16' }, 400)
  const id = await client.create('/transactions', addition)
  assert.equal((await client.summary(demoMonth)).balance, 827000)
  const [updated] = await client.budgets(demoMonth)
  assert.equal(updated.spent / updated.limit, 1.05)
  assert.equal(updated.spent - updated.limit, 3000)
  await other.send('GET', '/transactions/' + id, undefined, 404)
  await other.send('GET', '/summary?month=' + demoMonth + '&accountId=' + accounts[0].id, undefined, 404)
  assert.equal((await other.history()).total, 6)
  await personal.send('POST', '/auth/demo/reset', undefined, 403)
  await client.send('PUT', '/profile', { name: 'Teste', email: user.email })
  await client.send('PUT', '/profile', { name: 'Teste', email: 'teste@example.com' }, 400)
  await client.send('PUT', '/password', { currentPassword: password, newPassword: 'NovaSenha123' }, 403)
  await client.send('POST', '/auth/logout')
  client.cookie = space
  await client.send('GET', '/auth/me', undefined, 401)
  const reopened = (await client.send('POST', '/auth/demo')).json<User>()
  assert.equal(reopened.id, user.id)
  assert.equal(reopened.name, 'Teste')
  assert.equal((await client.history()).total, 7)
  await client.send('DELETE', '/transactions/' + id)
  assert.equal((await client.summary(demoMonth)).balance, 842000)
  await client.send('DELETE', '/transactions/' + summary.recent[0].id)
  assert.deepEqual((await client.send('POST', '/auth/demo/reset')).json(), user)
  assert.equal((await client.history()).total, 6)
  assert.equal((await client.summary(demoMonth)).balance, 842000)
  assert.equal((await personal.history()).total, 0)
})

test('chave da demo é separada da sessão normal e expira no servidor', async (t) => {
  const { client, user, space } = await openDemo(t)
  const sessionCookie = client.cookie
  client.cookie = space.replace('ft_demo=', 'ft_session=')
  await client.send('GET', '/auth/me', undefined, 401)
  await client.send('POST', '/auth/demo/reset', undefined, 401)
  await prisma.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(0) } })
  client.cookie = sessionCookie
  await client.send('GET', '/auth/me', undefined, 401)
  client.cookie = space
  const reopened = (await client.send('POST', '/auth/demo')).json<User>()
  t.after(async () => {
    await prisma.user.deleteMany({ where: { id: reopened.id } })
  })
  assert.notEqual(reopened.id, user.id)
  assert.equal(reopened.demo, true)
})

test('extrato mensal separa os dois lados da transferência e mantém o consolidado plano', async (t) => {
  const { client } = await openDemo(t)
  const [main, reserve] = await client.get<Account[]>('/accounts')
  const [transfer] = (await client.history('type=TRANSFER')).items
  assert.deepEqual(await client.get('/transactions/' + transfer.id), transfer)
  await client.send('PUT', '/transactions/' + transfer.id, { ...transfer, amount: 50000 })
  const closing = await client.get<Account[]>('/accounts?month=' + demoMonth)
  assert.deepEqual(
    closing.map((a) => a.balance),
    [492000, 350000],
  )
  const previous = await client.get<Account[]>('/accounts?month=2026-11')
  assert.deepEqual(
    previous.map((a) => a.balance),
    [100000, 300000],
  )
  const report = (account: Account) =>
    client.get<Summary>('/summary?month=' + demoMonth + '&accountId=' + account.id)
  const whole = await client.summary(demoMonth)
  const origin = await report(main)
  const destination = await report(reserve)
  assert.equal(whole.balance, 842000)
  assert.equal(origin.balance, 492000)
  assert.equal(destination.balance, 350000)
  assert.equal(origin.income, 640000)
  assert.equal(origin.expense, 198000)
  assert.deepEqual(origin.spending, whole.spending)
  assert.equal(destination.income, 0)
  assert.equal(destination.expense, 0)
  assert.equal(destination.recent.length, 1)
  assert.deepEqual(destination.spending, [])
  assert.deepEqual(destination.daily, [
    { date: '2026-12-01', balance: 300000 },
    { date: '2026-12-08', balance: 350000 },
  ])
  assert.deepEqual(
    whole.daily.slice(3, 5).map((p) => p.balance),
    [782000, 782000],
  )
  assert.deepEqual(
    origin.daily.slice(3, 5).map((p) => p.balance),
    [482000, 432000],
  )
})

test('Internet da demo é prevista até a baixa, que altera o saldo e o CSV uma única vez', async (t) => {
  const { client } = await openDemo(t)
  const [internet] = await client.get<Recurrence[]>('/recurrences')
  assert.equal(internet.nextDate, '2026-12-15')
  const confirm = () => client.create('/recurrences/' + internet.id + '/confirm', { date: internet.nextDate })
  const [one, two] = await Promise.all([confirm(), confirm()])
  assert.equal(one, two)
  assert.equal((await client.summary(demoMonth)).balance, 830000)
  const result = await client.send('GET', '/transactions/export?type=EXPENSE&from=2026-12-01&to=2026-12-31')
  const rows = result.body.trim().split(/\r?\n/).slice(1)
  assert.equal(rows.length, 4)
  assert.equal(
    rows.reduce((sum, line) => sum + Number(line.split(';').at(-1)!.replace(',', '')), 0),
    210000,
  )
  const [next] = await client.get<Recurrence[]>('/recurrences')
  assert.equal(next.nextDate, '2027-01-15')
  await client.send('POST', '/recurrences/' + internet.id + '/confirm', { date: next.nextDate }, 400)
})

test('remoção de categoria reatribui despesas, recorrências e orçamentos na mesma transação', async (t) => {
  const { client, expense, another, income } = await register(t)
  const { expense: foreign } = await register(t)
  const accountId = await client.account('Conta')
  const base = { categoryId: expense.id, accountId, type: 'EXPENSE', description: 'Curso', amount: 950 }
  const entry = await client.create('/transactions', { ...base, date })
  await client.create('/recurrences', { ...base, frequency: 'MONTHLY', nextDate: date })
  await client.create('/budgets', { month, limit: 1000, categoryId: expense.id })
  const path = '/categories/' + expense.id
  const missing = await client.send('DELETE', path, undefined, 400)
  assert.ok(missing.json<ApiError>().fields?.replacementId)
  await client.send('DELETE', path, { replacementId: foreign.id }, 404)
  await client.send('DELETE', path, { replacementId: income.id }, 400)
  await client.send('DELETE', path, { replacementId: expense.id }, 400)
  const conflicting = await client.create('/budgets', { month, limit: 1800, categoryId: another.id })
  await client.send('DELETE', path, { replacementId: another.id }, 400)
  assert.equal((await client.history()).items[0].categoryId, expense.id)
  await client.send('DELETE', '/budgets/' + conflicting)
  await client.send('DELETE', path, { replacementId: another.id })
  assert.equal((await client.history()).items[0].id, entry)
  assert.equal((await client.history()).items[0].categoryId, another.id)
  assert.equal((await client.get<Recurrence[]>('/recurrences'))[0].categoryId, another.id)
  assert.equal((await client.budgets())[0].categoryId, another.id)
  assert.equal((await client.budgets())[0].spent, 950)
  await client.send('DELETE', path, undefined, 404)
  await client.send('DELETE', '/categories/' + income.id)
})
