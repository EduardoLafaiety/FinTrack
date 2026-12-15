import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { today } from '../server/calendar.js'
import { cleanup } from './cleanup.js'
import type { Category } from '../shared/types.js'

test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })

test('desktop com filtros, edição e movimento compartilhado entre as páginas financeiras', async ({
  page,
}) => {
  const email = randomUUID() + '@example.test'
  const dialog = page.getByRole('dialog')
  const workspace = page.locator('.workspace')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const post = async (path: string, data: object) => {
    const response = await page.request.post('/api/' + path, { data })
    expect(response.ok(), path).toBe(true)
    return response.json()
  }

  async function navigate(name: string, motion: 'on' | 'off' = 'on') {
    await page.getByRole('link', { name, exact: true }).click()
    await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible()
    await expect(workspace).toHaveAttribute('data-motion', motion)
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page')
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(fits, 'Largura da página ' + name).toBe(true)
    if (name === 'Contas') await checkSpectrum('fan', motion)
    if (name === 'Orçamentos' || name === 'Recorrências') await checkSpectrum('dial', motion)
    if (['Contas', 'Categorias', 'Orçamentos', 'Recorrências'].includes(name)) {
      const ink = page.locator('.manage-ink .rgb-stroke')
      await expect(ink).toHaveAttribute('mask', /^url\(#/)
      await expect(ink).toHaveAttribute('stroke', /^url\(#/)
      await checkGradient('.manage-ink', motion)
    }
    if (name === 'Categorias') {
      await expect(page.locator('.mint-engraving ellipse').first()).toHaveCSS('stroke', /^url\(/)
      await expect(page.locator('.mint-symbol path').first()).toHaveCSS('stroke', /^url\(/)
      await checkGradient('.category-mint', motion)
    }
  }

  async function checkGradient(container: string, motion: 'on' | 'off') {
    const gradients = page.locator(container + ' linearGradient')
    await expect(gradients.first()).toBeAttached()
    for (const gradient of await gradients.all()) {
      await expect(gradient).toHaveAttribute('gradientTransform', /\S/)
      const colors = await gradient.locator('stop').evaluateAll((stops) =>
        new Set(stops.map((stop) => getComputedStyle(stop).stopColor)).size,
      )
      expect(colors).toBeGreaterThan(2)
      const before = (await gradient.getAttribute('gradientTransform'))!
      if (motion === 'on') {
        await expect(gradient).not.toHaveAttribute('gradientTransform', before)
      } else {
        await page.evaluate(async () => {
          const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
          await frame()
          await frame()
        })
        expect(await gradient.getAttribute('gradientTransform')).toBe(before)
      }
    }
  }

  async function checkSpectrum(piece: 'fan' | 'dial', motion: 'on' | 'off') {
    const pieces = page.locator(piece === 'fan' ? '.fan-card' : '.metal-dial')
    await expect(pieces).toHaveCount(piece === 'fan' ? 3 : 1)
    for (const item of await pieces.all()) {
      const layer = item.locator(`.${piece}-spectrum`)
      await expect(layer).toHaveCSS('animation-name', motion === 'on' ? `${piece}-rgb` : 'none')
      if (motion === 'on') {
        await expect(layer).toHaveCSS('animation-duration', '8s')
        await expect(layer).toHaveCSS('animation-play-state', 'running')
      }
    }
  }

  async function inspectEditor(action: string, field: string, value: string) {
    const trigger = button(action)
    await trigger.press('Enter')
    await expect(dialog.getByLabel(field, { exact: true })).toHaveValue(value)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  }

  async function changeMotion(reduce: boolean) {
    await navigate('Meu perfil', reduce ? 'on' : 'off')
    await page.getByRole('checkbox', { name: 'Reduzir movimento' }).setChecked(reduce)
    await button('Salvar preferências').press('Enter')
    await expect(workspace).toHaveAttribute('data-motion', reduce ? 'off' : 'on')
  }

  try {
    await post('auth/register', { name: 'Rita', email, password: randomUUID() })
    const { id: accountId } = await post('accounts', {
      name: 'Corrente',
      type: 'CHECKING',
      initialBalance: 50000,
    })
    await post('accounts', { name: 'Reserva', type: 'SAVINGS', initialBalance: 0 })
    const categories: Category[] = await (await page.request.get('/api/categories')).json()
    const categoryId = categories.find((c) => c.name === 'Alimentação')!.id
    const date = today()
    const expense = { accountId, categoryId, type: 'EXPENSE' }
    await post('transactions', { ...expense, date, amount: 7500, description: 'Feira semanal' })
    await post('budgets', { month: date.slice(0, 7), categoryId, limit: 10000 })
    await post('recurrences', {
      ...expense,
      nextDate: date,
      description: 'Cesta mensal',
      frequency: 'MONTHLY',
      amount: 2500,
    })
    await page.goto('/app')
    await expect(page.getByTestId('balance')).toHaveText('R$ 425,00')

    await test.step('Selecionar uma conta, abrir o extrato e voltar ao mesmo item', async () => {
      await navigate('Contas')
      await expect(page.locator('.manage-total')).toContainText('R$ 425,00')
      await page.getByRole('heading', { name: 'Reserva' }).getByRole('button').press('Enter')
      await expect(page.locator('.account-fan')).toContainText('Reserva')
      await expect(page.locator('.fan-card').first()).toHaveCSS('animation-name', 'open-fan')
      await inspectEditor('Editar Corrente', 'Nome da conta', 'Corrente')
      const trigger = button('Ver extrato de Corrente')
      await trigger.press('Enter')
      await button('Filtros').click()
      await expect(page.getByRole('combobox', { name: 'Conta' })).toHaveValue(accountId)
      await expect(page.getByRole('button', { name: /Feira semanal/ })).toBeVisible()
      await page.goBack()
      await expect(trigger).toBeFocused()
      await expect(page.locator('.account-fan')).toContainText('Corrente')
    })

    await test.step('Gravar a escolha da categoria ao abrir e voltar do histórico', async () => {
      await navigate('Categorias')
      await inspectEditor('Editar Alimentação', 'Nome da categoria', 'Alimentação')
      const symbol = page.locator('.category-mint .mint-symbol')
      await button('Alimentação').press('Space')
      await expect(symbol).toHaveClass(/lucide-shopping-cart/)
      await button('Transporte').press('Space')
      await expect(button('Transporte')).toHaveAttribute('aria-pressed', 'true')
      await expect(symbol).toBeVisible()
      await expect(symbol).toHaveClass(/lucide-car\b/)
      await button('Ver movimentações de Alimentação').press('Enter')
      await expect(page.getByText('1 registro', { exact: true })).toBeVisible()
      await expect(page).toHaveURL(new RegExp('categoryId=' + categoryId))
      await page.goBack()
      await expect(button('Ver movimentações de Alimentação')).toBeFocused()
      await expect(button('Alimentação')).toHaveAttribute('aria-pressed', 'true')
    })

    const foodBudget = page.getByRole('listitem').filter({ hasText: 'Alimentação' })
    await test.step('Persistir a opção de movimento e confirmar um vencimento', async () => {
      await navigate('Recorrências')
      await changeMotion(true)
      await page.reload()
      await navigate('Orçamentos', 'off')
      await expect(foodBudget).toContainText('R$ 25,00 disponíveis')
      await expect(foodBudget.locator('.budget-track span')).toHaveCSS('animation-name', 'none')
      await expect(foodBudget).toContainText('75%')
      await navigate('Recorrências', 'off')
      await expect(page.locator('.recurring-date time')).toHaveAttribute('datetime', date)
      await button('Confirmar Cesta mensal').click()
      await dialog.getByRole('button', { name: 'Confirmar', exact: true }).click()
      await expect(dialog).toBeHidden()
      await expect(page.locator('.date-mark svg')).toBeVisible()
      await expect(page.locator('.recurring-date time')).not.toHaveAttribute('datetime', date)
      await expect(button('Confirmar Cesta mensal')).toHaveCount(0)
    })

    await test.step('Inspecionar com o teclado os pontos do relatório e as despesas do orçamento', async () => {
      await navigate('Relatórios', 'off')
      await expect(page.getByRole('table')).toContainText('-R$ 100,00')
      const point = page.getByRole('button', { name: /saldo R\$\s*400,00, abrir movimentações/ }).last()
      await point.focus()
      await expect(page.locator('.plot-callout')).toContainText('R$ 400,00')
      await page.keyboard.press('Escape')
      await expect(page.locator('.plot-callout')).toHaveCount(0)
      await point.hover()
      await expect(page.locator('.plot-callout')).toContainText('R$ 400,00')
      await point.press('Enter')
      await expect(page.getByText('2 registros', { exact: true })).toBeVisible()
      await button('Filtros').click()
      await expect(page.getByLabel('De', { exact: true })).toHaveValue(date)
      await expect(page.getByLabel('Até', { exact: true })).toHaveValue(date)
      await changeMotion(false)
      await navigate('Orçamentos')
      await expect(foodBudget).toContainText('Limite atingido')
      await expect(foodBudget.locator('.budget-track span')).toHaveCSS('animation-name', 'consume')
      await button('Ver despesas de Alimentação, 100% do limite').press('Enter')
      await expect(page.getByText('2 registros', { exact: true })).toBeVisible()
      await button('Filtros').click()
      await expect(page.getByLabel('De', { exact: true })).toHaveValue(date.slice(0, 7) + '-01')
      await expect(page.getByRole('combobox', { name: 'Categoria' })).toHaveValue(categoryId)
      await expect(page.getByRole('combobox', { name: 'Tipo' })).toHaveValue('EXPENSE')
    })

    await test.step('Recuperar a busca, o foco e a categoria ao sair de um lançamento', async () => {
      await page.getByLabel('Buscar descrição').fill('Cesta')
      await expect(page.getByText('1 registro', { exact: true })).toBeVisible()
      const selected = page.getByRole('button', { name: /Cesta mensal/ })
      await selected.press('Enter')
      await expect(dialog.getByLabel('Descrição')).toHaveValue('Cesta mensal')
      await expect(dialog).toHaveAccessibleName('Cesta mensal')
      await expect(dialog).toContainText('Corrente')
      await page.reload()
      await expect(dialog).toHaveAccessibleName('Cesta mensal')
      await page.keyboard.press('Escape')
      await expect(selected).toBeFocused()
      await expect(page.getByLabel('Buscar descrição')).toHaveValue('Cesta')
      await button('Limpar filtros').click()
      await expect(page.getByText('2 registros', { exact: true })).toBeVisible()
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await expect(workspace).toHaveAttribute('data-motion', 'off')
      await navigate('Contas', 'off')
      await expect(page.locator('.fan-card').first()).toHaveCSS('animation-name', 'none')
      await navigate('Categorias', 'off')
      await expect(page.locator('.category-mint')).toHaveCSS('animation-name', 'none')
    })
  } finally {
    await cleanup(email)
  }
})
