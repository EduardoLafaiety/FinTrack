import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { prisma } from '../server/db.js'
import { today } from '../server/calendar.js'
import type { Category } from '../shared/types.js'

test('login, teclado, período, CSV filtrado além da página e alteração de senha', async ({ page }) => {
  const email = randomUUID() + '@example.test'
  const password = 'Acesso123!'
  const client = page.request
  const post = async (path: string, data?: object) => {
    const response = await client.post('/api/' + path, { data })
    expect(response.ok()).toBeTruthy()
    return response.json()
  }

  try {
    await post('auth/register', { name: 'Caio', email, password })
    const { id: accountId } = await post('accounts', { name: 'Digital', type: 'CHECKING', initialBalance: 0 })
    const categories: Category[] = await (await client.get('/api/categories')).json()
    const categoryId = categories.find((c) => c.name === 'Alimentação')!.id
    const day = today()
    for (let i = 0; i < 13; i++) {
      await post('transactions', {
        date: day,
        type: 'EXPENSE',
        description: i === 0 ? 'Almoço' : 'Feira ' + i,
        amount: 1000,
        accountId,
        categoryId,
      })
    }
    await post('auth/logout')
    await page.goto('/')
    await page.locator('header').getByRole('link', { name: 'Entrar', exact: true }).click()
    await expect(page).toHaveURL('/entrar')
    await page.getByLabel('E-mail', { exact: true }).fill(email)
    await page.getByLabel('Senha', { exact: true }).fill(password)
    await page.keyboard.press('Enter')
    const balance = page.getByTestId('balance')
    await expect(balance).toContainText('-R$ 130,00')
    await test.step('Retornar ao painel pela página inicial com a sessão restaurada', async () => {
      await page.goto('/')
      await page.getByRole('button', { name: 'Abrir menu' }).click()
      await page.getByRole('link', { name: 'Meu painel', exact: true }).click()
      await expect(page).toHaveURL('/app')
      await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible()
      await expect(balance).toContainText('-R$ 130,00')
    })
    const action = page.getByRole('button', { name: 'Nova movimentação' })
    await action.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(action).toBeFocused()
    const calendar = page.getByRole('button', { name: /^\p{L}+ \d{4}$/u })
    await calendar.click()
    await page.getByRole('button', { name: 'Ano anterior' }).click()
    await page.getByRole('button', { name: 'Janeiro', exact: true }).click()
    await expect(page.getByText('Nenhuma despesa no mês selecionado.')).toBeVisible()
    await expect(balance).toHaveText('R$ 0,00')
    await calendar.click()
    await page.getByRole('button', { name: 'Mês atual' }).click()
    await expect(balance).toHaveText('-R$ 130,00')
    await page.getByRole('link', { name: 'Relatórios' }).click()
    await expect(page.getByRole('cell', { name: '-R$ 130,00' })).toBeVisible()
    await page.getByRole('button', { name: /Alimentação.*100%/ }).click()
    await expect(page.getByText('13 registros')).toBeVisible()
    const search = page.getByLabel('Buscar descrição')
    await search.fill('inexistente')
    await expect(page.getByText('Nenhuma movimentação para estes filtros.')).toBeVisible()
    await search.fill('Feira')
    await expect(page.getByText('12 registros')).toBeVisible()
    await page.getByRole('button', { name: 'Próxima página' }).click()
    await expect(page.getByText('Página 2 de 2')).toBeVisible()
    await expect(page.getByRole('button', { name: /Feira \d+/ })).toHaveCount(2)
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Exportar CSV' }).click()
    const file = await pending
    const csv = await readFile(await file.path(), 'utf8')
    expect(csv.match(/;Feira /g)).toHaveLength(12)
    expect(csv).not.toContain('Almoço')

    await page.getByRole('link', { name: /Meu perfil/ }).click()
    await page.getByLabel('Nome', { exact: true }).fill('Caio Silva')
    await page.getByRole('button', { name: 'Salvar perfil' }).click()
    await expect(page.getByText('Perfil atualizado.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('Caio Silva')
    await page.getByLabel('Iniciais', { exact: true }).fill('cas')
    await page.getByLabel('Ocultar valores').check()
    await page.getByRole('button', { name: 'Salvar preferências' }).click()
    await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('CAS')
    const nextPassword = 'OutroAcesso123!'
    const current = page.getByLabel('Senha atual')
    await current.fill('SenhaIncorreta!')
    await page.getByLabel('Nova senha').fill(nextPassword)
    await page.getByRole('button', { name: 'Alterar senha' }).click()
    await expect(current).toHaveAccessibleDescription('Senha atual incorreta.')
    await expect(page.getByLabel('Nova senha')).toHaveValue(nextPassword)
    await current.fill(password)
    await page.getByRole('button', { name: 'Alterar senha' }).click()
    await expect(page.getByText('Senha alterada.')).toBeVisible()
    await page.getByRole('button', { name: 'Sair' }).click()
    await expect(page).toHaveURL('/entrar')
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
    await test.step('Recusar a senha anterior e recuperar o perfil pela nova senha', async () => {
      const login = page.getByLabel('E-mail', { exact: true })
      const secret = page.getByLabel('Senha', { exact: true })
      await login.fill(email)
      await secret.fill(password)
      await secret.press('Enter')
      await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.')
      await expect(login).toHaveValue(email)
      await secret.fill(nextPassword)
      await secret.press('Enter')
      await expect(page).toHaveURL('/app')
      await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('CAS')
      await expect(balance).toHaveText('R$ ••••••')
      await page.getByRole('button', { name: 'Mostrar saldo' }).press('Enter')
      await expect(balance).toHaveText('-R$ 130,00')
      await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('Caio Silva')
      await page.reload()
      await expect(balance).toHaveText('-R$ 130,00')
      await page.getByRole('button', { name: 'Ocultar saldo' }).click()
      await expect(balance).toHaveText('R$ ••••••')
      await page.getByRole('button', { name: 'Mostrar saldo' }).click()
      await expect(balance).toHaveText('-R$ 130,00')
    })
  } finally {
    await prisma.user.deleteMany({ where: { email } })
  }
})
