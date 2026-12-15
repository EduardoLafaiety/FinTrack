import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Account, Category, Summary } from '../shared/types.js'
import { demoRequest } from '../src/pagesDemo.js'

test('Pages permite testar o orçamento sem servidor e restaurar os dados da aba', async () => {
  const summary = async (): Promise<Summary> => (await demoRequest('/summary?month=2026-12')).json()
  assert.equal((await demoRequest('/auth/demo', 'POST')).ok, true)
  const original = await summary()
  assert.equal(original.balance, 842000)
  const accounts: Account[] = await (await demoRequest('/accounts')).json()
  const categories: Category[] = await (await demoRequest('/categories')).json()
  const created = await demoRequest('/transactions', 'POST', {
    type: 'EXPENSE', date: '2026-12-15', amount: 15000, description: 'Feira',
    accountId: accounts.find((a) => a.name === 'Conta principal')!.id,
    categoryId: categories.find((c) => c.name === 'Alimentação')!.id,
  })
  assert.equal(created.ok, true)
  assert.equal((await summary()).balance, 827000)
  const [food] = await (await demoRequest('/budgets?month=2026-12')).json()
  assert.equal(food.spent, 63000)
  assert.equal(food.limit, 60000)
  const csv = await (await demoRequest('/transactions/export?search=Feira')).text()
  assert.match(csv, /;Feira;/)
  assert.doesNotMatch(csv, /Mercado/)
  await demoRequest('/auth/demo/reset', 'POST')
  assert.deepEqual(await summary(), original)
  await demoRequest('/auth/logout', 'POST')
  assert.equal((await demoRequest('/auth/me')).status, 401)
})
