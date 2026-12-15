import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { prisma } from '../server/db.js'

const first = 'Conta principal'
const second = 'Reserva'
const purchase = 'Feira da semana'
const transfer = 'Guardar na reserva'

function navigation(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true }).click()
}

async function save(page: Page) {
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(dialog).toBeHidden()
}

async function createAccount(page: Page, name: string, initial: string) {
  await page.getByRole('button', { name: 'Nova conta', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome da conta').fill(name)
  await dialog.getByLabel('Saldo inicial (R$)').fill(initial)
  await save(page)
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function record(
  page: Page,
  type: 'Receita' | 'Despesa' | 'Transferência',
  description: string,
  amount: string,
) {
  await page.getByRole('button', { name: 'Nova movimentação', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText(type, { exact: true }).click()
  await dialog.getByLabel('Descrição').fill(description)
  await dialog.getByLabel('Valor (R$)').fill(amount)
  if (type === 'Transferência') {
    await dialog.getByLabel('Conta de origem').selectOption({ label: first })
    const destination = dialog.getByLabel('Conta de destino')
    await destination.selectOption({ label: first })
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(destination).toHaveAccessibleDescription('Escolha uma conta diferente da origem.')
    await expect(dialog.getByLabel('Valor (R$)')).toHaveValue(amount)
    await expect(dialog.getByLabel('Descrição')).toHaveValue(description)
    await destination.selectOption({ label: second })
  } else {
    await dialog.getByLabel('Conta', { exact: true }).selectOption({ label: first })
    await dialog
      .getByLabel('Categoria')
      .selectOption({ label: type === 'Receita' ? 'Salário' : 'Alimentação' })
  }
  await save(page)
}

async function balances(page: Page, a: string, b: string) {
  await navigation(page, 'Contas')
  for (const [name, value] of [
    [first, a],
    [second, b],
  ]) {
    const account = page.getByRole('listitem').filter({ hasText: name })
    await expect(account.getByText(value, { exact: true })).toBeVisible()
  }
}

async function budget(page: Page, spent: string, status: string) {
  const row = page.getByRole('listitem').filter({ hasText: 'Alimentação' })
  await expect(row).toContainText(spent + ' gastos de R$ 200,00')
  await expect(row).toContainText(status)
}

test('sessão, lançamentos, orçamento e transferências persistem após recarregar a página', async ({
  page,
}) => {
  const email = `e2e-${randomUUID()}@example.test`
  const dialog = page.getByRole('dialog')
  const total = page.getByTestId('balance')

  try {
    await test.step('Cadastrar usuário e informar saldos iniciais', async () => {
      await page.goto('/')
      await page.locator('header').getByRole('link', { name: 'Criar conta', exact: true }).click()
      await expect(page).toHaveURL('/cadastro')
      await page.getByLabel('Nome', { exact: true }).fill('Ana Teste')
      await page.getByLabel('E-mail', { exact: true }).fill(email)
      await page.getByLabel('Senha', { exact: true }).fill('Teste!12345')
      await page.getByRole('button', { name: 'Criar conta' }).click()
      await expect(page).toHaveURL('/app')
      await expect(total).toHaveText('R$ 0,00')
      await expect(page.getByRole('button', { name: 'Criar primeira conta' })).toBeVisible()
      await expect(page.getByText('Nenhuma movimentação neste mês.')).toBeVisible()
      await navigation(page, 'Contas')
      await createAccount(page, first, '1.000,00')
      await createAccount(page, second, '200,00')
      await navigation(page, 'Visão geral')
      await expect(total).toContainText('R$ 1.200,00')
    })

    await test.step('Registrar receita e despesa e conferir a sessão restaurada', async () => {
      await record(page, 'Receita', 'Pagamento mensal', '500,00')
      await expect(total).toContainText('R$ 1.700,00')
      await record(page, 'Despesa', purchase, '150,00')
      await page.reload()
      await expect(total).toContainText('R$ 1.550,00')
      await balances(page, 'R$ 1.350,00', 'R$ 200,00')
    })

    await test.step('Definir limite e transferir sem afetar o consumo da categoria', async () => {
      await navigation(page, 'Orçamentos')
      await page.getByRole('button', { name: 'Novo orçamento' }).click()
      await dialog.getByLabel('Categoria').selectOption({ label: 'Alimentação' })
      await dialog.getByLabel('Limite (R$)').fill('200,00')
      await save(page)
      await budget(page, 'R$ 150,00', 'R$ 50,00 disponíveis')
      await navigation(page, 'Visão geral')
      await record(page, 'Transferência', transfer, '100,00')
      await expect(total).toContainText('R$ 1.550,00')
      await balances(page, 'R$ 1.250,00', 'R$ 300,00')
      await navigation(page, 'Orçamentos')
      await budget(page, 'R$ 150,00', 'R$ 50,00 disponíveis')
    })

    await test.step('Corrigir a despesa e verificar excesso no orçamento', async () => {
      await navigation(page, 'Movimentações')
      await expect(page.getByText('3 registros')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Pagamento mensal' })).toContainText('+ R$ 500,00')
      await expect(page.getByRole('button', { name: purchase })).toContainText('− R$ 150,00')
      await page.getByRole('button', { name: purchase }).click()
      await expect(dialog).toHaveAccessibleName(purchase)
      await dialog.getByLabel('Valor (R$)').fill('220,00')
      await save(page)
      await navigation(page, 'Orçamentos')
      await budget(page, 'R$ 220,00', 'R$ 20,00 em excesso')
      await expect(page.getByText('Limite ultrapassado')).toBeVisible()
      await navigation(page, 'Visão geral')
      await expect(total).toContainText('R$ 1.480,00')
    })

    await test.step('Excluir a transferência e conferir os dois saldos finais', async () => {
      await navigation(page, 'Movimentações')
      await page.getByRole('button', { name: transfer }).click()
      await dialog.getByRole('button', { name: 'Excluir' }).click()
      await expect(dialog).toHaveAccessibleName('Excluir movimentação?')
      await dialog.getByRole('button', { name: 'Excluir' }).click()
      await expect(dialog).toBeHidden()
      await page.reload()
      await expect(page.getByText('2 registros')).toBeVisible()
      await expect(page.getByRole('button', { name: transfer })).toHaveCount(0)
      await balances(page, 'R$ 1.280,00', 'R$ 200,00')
      await navigation(page, 'Visão geral')
      await expect(total).toContainText('R$ 1.480,00')
    })
  } finally {
    await prisma.user.deleteMany({ where: { email } })
  }
})
