import { readFile } from 'node:fs/promises'
import { expect, test as base, type Page } from '@playwright/test'
import { prisma } from '../server/db.js'
import type { User } from '../shared/types.js'

// A requisição e a página compartilham um contexto vazio e exclusivo de cada cenário.
const test = base.extend<{ demo: Page }>({
  demo: async ({ page }, use) => {
    const response = await page.request.post('/api/auth/demo')
    await expect(response).toBeOK()
    const user: User = await response.json()
    expect(user.demo).toBe(true)
    try {
      await page.goto('/app')
      await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
      await use(page)
    } finally {
      await prisma.user.deleteMany({
        where: { id: user.id, email: { endsWith: '@demo.fintrack.invalid' } },
      })
    }
  },
})

function navigate(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true }).click()
}

async function accounts(page: Page, main: string, reserve: string) {
  await navigate(page, 'Contas')
  for (const [name, initial, balance] of [
    ['Conta principal', 'R$ 1.000,00', main],
    ['Reserva', 'R$ 3.000,00', reserve],
  ]) {
    const row = page.getByRole('listitem').filter({ hasText: name })
    await expect(row).toContainText('Saldo inicial ' + initial)
    await expect(row.getByText(balance, { exact: true })).toBeVisible()
  }
}

async function indicators(page: Page) {
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
  await expect(page.getByRole('button', { name: 'Receitas' })).toContainText('R$ 6.400,00')
  await expect(page.getByRole('button', { name: 'Despesas' })).toContainText('R$ 1.980,00')
  await expect(page.getByText('+ R$ 4.420,00', { exact: true })).toBeVisible()
}

test('Ana começa em dezembro com seis movimentações, duas contas e resultado de R$ 4.420,00', async ({
  demo: page,
}) => {
  await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('Ana Lima')
  await expect(page.getByRole('button', { name: 'Dezembro 2026' })).toBeVisible()
  await indicators(page)
  await accounts(page, 'R$ 4.420,00', 'R$ 4.000,00')
  await page.getByRole('button', { name: 'Ver extrato de Conta principal' }).click()
  const history = page.getByRole('region', { name: 'Histórico' })
  await expect(history.getByRole('status')).toHaveText('6 registros')
  for (const [date, description, value] of [
    ['02 dez', 'Salário', '+ R$ 5.600,00'],
    ['04 dez', 'Aluguel', '− R$ 1.300,00'],
    ['06 dez', 'Mercado', '− R$ 480,00'],
    ['08 dez', 'Para a Reserva', '− R$ 1.000,00'],
    ['10 dez', 'Projeto freelance', '+ R$ 800,00'],
    ['12 dez', 'Combustível', '− R$ 200,00'],
  ]) {
    const row = history.getByRole('button', { name: description })
    await expect(row).toContainText(date)
    await expect(row).toContainText(value)
  }
})

test('editar a transferência muda as duas contas e mantém o gráfico consolidado plano em 08/12', async ({
  demo: page,
}) => {
  await navigate(page, 'Movimentações')
  await page.getByRole('button', { name: /Para a Reserva/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Conta principal → Reserva')
  await dialog.getByLabel('Valor (R$)').fill('500,00')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: /Para a Reserva/ })).toContainText('R$ 500,00')
  await accounts(page, 'R$ 4.920,00', 'R$ 3.500,00')
  await navigate(page, 'Visão geral')
  await indicators(page)
  const chart = page.getByRole('group', { name: 'Saldo ao fim de cada dia com movimentação' })
  for (const day of ['06', '08']) {
    await expect(chart.getByRole('button', { name: day + '/12/2026, saldo R$ 7.820,00' })).toBeVisible()
  }
})

test('despesa de R$ 150 leva Alimentação de 80% a 105% e pode ser excluída pelo alerta', async ({
  demo: page,
}) => {
  await navigate(page, 'Orçamentos')
  const food = page.getByRole('listitem').filter({ hasText: 'Alimentação' })
  await expect(food).toContainText('R$ 480,00 gastos de R$ 600,00')
  await expect(food).toContainText('80%')
  await expect(food).toContainText('R$ 120,00 disponíveis')
  await navigate(page, 'Visão geral')
  await page.getByRole('button', { name: 'Nova movimentação' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Valor (R$)').fill('150,00')
  await dialog.getByLabel('Descrição').fill('Feira de domingo')
  await dialog.getByLabel('Conta', { exact: true }).selectOption({ label: 'Conta principal' })
  await dialog.getByLabel('Categoria').selectOption({ label: 'Alimentação' })
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.270,00')
  const alert = page.getByRole('button', { name: /Alimentação.*105%/ })
  await expect(alert).toContainText('Limite ultrapassado em R$ 30,00')
  await alert.click()
  const history = page.getByRole('region', { name: 'Histórico' })
  await expect(history).toContainText('Alimentação / Despesas')
  await expect(history.getByRole('status')).toHaveText('2 registros')
  await expect(history.getByRole('button', { name: /Mercado/ })).toBeVisible()
  await history.getByRole('button', { name: /Feira de domingo/ }).click()
  await dialog.getByRole('button', { name: 'Excluir' }).click()
  await expect(dialog).toHaveAccessibleName('Excluir movimentação?')
  await dialog.getByRole('button', { name: 'Excluir' }).click()
  await expect(history.getByRole('status')).toHaveText('1 registro')
  await expect(history.getByRole('button', { name: /Feira de domingo/ })).toHaveCount(0)
  await navigate(page, 'Visão geral')
  await indicators(page)
  await expect(page.getByRole('button', { name: /Alimentação.*80%/ })).toBeVisible()
})

test('confirmar Internet persiste um único pagamento e o CSV contém quatro despesas de R$ 2.100 no total', async ({
  demo: page,
}) => {
  await page.getByRole('link', { name: /Internet/ }).click()
  const recurrence = page.getByRole('listitem').filter({ hasText: 'Internet' })
  await expect(recurrence).toContainText('15/12/2026')
  await expect(recurrence).toContainText('R$ 120,00')
  await recurrence.getByRole('button', { name: 'Confirmar Internet' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click()
  await expect(recurrence).toContainText('15/01/2027')
  await navigate(page, 'Visão geral')
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.300,00')
  await page.reload()
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.300,00')
  await page.getByRole('button', { name: 'Despesas' }).click()
  const history = page.getByRole('region', { name: 'Histórico' })
  await expect(history.getByRole('status')).toHaveText('4 registros')
  await expect(history.getByRole('button', { name: /Internet/ })).toHaveCount(1)
  const downloading = page.waitForEvent('download')
  await history.getByRole('button', { name: 'Exportar CSV' }).click()
  const file = await downloading
  const csv = await readFile(await file.path(), 'utf8')
  const [header, ...lines] = csv.trim().split('\r\n')
  expect(header).toBe('Data;Tipo;Descrição;Conta;Destino;Categoria;Valor (R$)')
  expect(lines).toHaveLength(4)
  expect(lines.filter((row) => row.includes(';Internet;'))).toHaveLength(1)
  let total = 0
  for (const line of lines) {
    const [date, kind, , , , , amount] = line.split(';')
    expect(date).toMatch(/^2026-12-\d{2}$/)
    expect(kind).toBe('Despesa')
    total += Number(amount.replace(',', ''))
  }
  expect(total).toBe(210_000)
})
