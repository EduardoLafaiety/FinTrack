import assert from 'node:assert/strict'
import { test } from 'node:test'
import { followingDate, monthOffset } from '../server/calendar.js'
import { balances, cents, dailyBalances, totals } from '../server/ledger/math.js'

test('centavos preservam a exatidão de subtotais e recusam totais fora da faixa segura', () => {
  assert.equal(cents(9_007_199_254_740_991n), Number.MAX_SAFE_INTEGER)
  assert.throws(() => cents(9_007_199_254_740_992n), RangeError)
  assert.throws(() => cents(-9_007_199_254_740_992n), RangeError)
  assert.deepEqual(
    totals([
      { type: 'INCOME', amount: 10 },
      { type: 'EXPENSE', amount: 7 },
      { type: 'INCOME', amount: 20 },
      { type: 'TRANSFER', amount: 1_000 },
    ]),
    { income: 30, expense: 7 },
  )
})

test('transferência afeta os dois saldos e aceita saldo negativo na origem', () => {
  const result = balances(
    [
      { id: 'A', initialBalance: 10 },
      { id: 'B', initialBalance: 30 },
      { id: 'C', initialBalance: -5 },
    ],
    [
      { type: 'INCOME', amount: 15, accountId: 'A', destinationId: null },
      { type: 'EXPENSE', amount: 5, accountId: 'B', destinationId: null },
      { type: 'TRANSFER', amount: 40, accountId: 'A', destinationId: 'B' },
    ],
  )
  assert.deepEqual(Object.fromEntries(result), { A: -15, B: 65, C: -5 })
  assert.equal(
    [...result.values()].reduce((sum, value) => sum + value, 0),
    45,
  )
})

test('evolução diária fecha o dia 01, agrega lançamentos da mesma data e mantém meses vazios', () => {
  const daily = dailyBalances('2026-12', 700, [
    { date: '2026-11-30', accountId: 'A', type: 'EXPENSE', amount: 350 },
    { date: '2026-12-28', accountId: 'A', type: 'EXPENSE', amount: 450 },
    { date: '2026-12-01', accountId: 'A', type: 'INCOME', amount: 800 },
    { date: '2026-12-28', accountId: 'B', type: 'INCOME', amount: 300 },
    { date: '2026-12-28', accountId: 'A', type: 'TRANSFER', amount: 350 },
    { date: '2026-12-04', accountId: 'A', type: 'INCOME', amount: 50 },
  ])
  assert.deepEqual(daily, [
    { date: '2026-12-01', balance: 800 },
    { date: '2026-12-04', balance: 850 },
    { date: '2026-12-28', balance: 700 },
  ])
  assert.deepEqual(dailyBalances('2027-01', -175, []), [{ date: '2027-01-01', balance: -175 }])
})

test('o vencimento mensal volta ao dia de referência após meses curtos', () => {
  const anchor = '2023-01-31'
  const february = followingDate(anchor, anchor, 'MONTHLY')
  assert.equal(february, '2023-02-28')
  assert.equal(followingDate(anchor, february, 'MONTHLY'), '2023-03-31')
  assert.equal(followingDate(anchor, '2024-01-31', 'MONTHLY'), '2024-02-29')
  assert.equal(followingDate(anchor, '2024-03-31', 'MONTHLY'), '2024-04-30')
  assert.equal(followingDate(anchor, '2024-04-30', 'MONTHLY'), '2024-05-31')
})

test('virada do ano e ano bissexto seguem o calendário civil', () => {
  assert.equal(monthOffset('2024-01', -1), '2023-12')
  assert.equal(followingDate('2023-12-29', '2023-12-29', 'WEEKLY'), '2024-01-05')
  assert.equal(followingDate('2024-02-29', '2024-02-29', 'YEARLY'), '2025-02-28')
  assert.equal(followingDate('2024-02-29', '2027-02-28', 'YEARLY'), '2028-02-29')
})
