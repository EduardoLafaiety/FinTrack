import { expect, test as base, type Page } from '@playwright/test'
import { prisma } from '../server/db.js'
import type { User } from '../shared/types.js'

const test = base.extend<{ demo: Page }>({
  demo: async ({ page }, use) => {
    const failures: string[] = []
    page.on('pageerror', (e) => failures.push(e.message))
    await page.goto('/')
    await expect(page.locator('[data-renderer]')).toBeVisible()
    const response = page.waitForResponse('**/api/auth/demo')
    await page.getByRole('button', { name: 'Explorar demo' }).click()
    const user: User = await (await response).json()
    try {
      await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
      await use(page)
      expect(failures).toEqual([])
    } finally {
      await prisma.user.deleteMany({ where: { id: user.id, email: { endsWith: '@demo.fintrack.invalid' } } })
    }
  },
})
test.use({ viewport: { width: 1440, height: 900 } })

test('demo, busca, lançamento direto, recarga e Voltar restauram a linha e os filtros', async ({
  demo: page,
}) => {
  const canvas = await page.locator('[data-renderer] canvas').first().elementHandle()
  await page.getByRole('button', { name: 'Ver todas' }).click()
  await expect(page).toHaveURL(/movimentacoes\?mes=2026-12/)
  await expect(page.getByText('6 registros')).toBeVisible()
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true)
  await page.getByRole('searchbox').fill('Mercado')
  await expect(page.getByText('1 registro')).toBeVisible()
  const row = page.getByRole('button', { name: /Mercado/ })
  await row.press('Enter')
  await expect(page).toHaveURL(/movimentacoes\/[^?]+\?.*search=Mercado/)
  const detail = page.getByRole('dialog')
  await expect(detail).toContainText('Conta principal')
  await page.reload()
  await expect(detail.getByLabel('Descrição')).toHaveValue('Mercado')
  await page.goBack()
  await expect(page.getByRole('searchbox')).toHaveValue('Mercado')
  await expect(row).toBeFocused()
  await page.goForward()
  await expect(detail.getByLabel('Descrição')).toHaveValue('Mercado')
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
  await page.getByText('Limpar filtros').click()
  await expect(page.getByText('6 registros')).toBeVisible()
})

test('trocas rápidas mantêm a última rota e os pontos do gráfico abrem a data pelo teclado', async ({
  demo: page,
}) => {
  await page.evaluate(() => {
    for (const slug of ['contas', 'orcamentos', 'categorias', 'movimentacoes', 'relatorios']) {
      document.querySelector<HTMLAnchorElement>('nav a[href*="/app/' + slug + '"]')!.click()
    }
  })
  await expect(page.getByRole('heading', { name: 'Relatórios', level: 1 })).toBeVisible()
  await page.getByText('Ver saldos em tabela').click()
  await expect(page.locator('.data-table tbody tr')).toHaveCount(7)
  const point = page.getByRole('button', { name: /08\/12\/2026, saldo/ })
  await point.focus()
  await expect(page.locator('.plot-callout')).toContainText('R$ 7.820,00')
  await point.press('Enter')
  await expect(page.getByText('1 registro')).toBeVisible()
  await expect(page.getByRole('button', { name: /Para a Reserva/ })).toBeVisible()
  await page.goBack()
  await expect(point).toBeFocused()
  await page.getByRole('link', { name: 'Meu perfil' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Ana Teste')
  await page.getByRole('button', { name: 'Salvar perfil' }).click()
  await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('Ana Teste')
  await page.getByRole('button', { name: 'Restaurar demonstração' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurar', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Dados do perfil' })).toContainText('Ana Lima')
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
})

test('movimento do cartão, navegação por data e preferência de animações', async ({ demo: page }) => {
  const spin = page.getByRole('button', { name: 'Girar a moeda e iluminar o cartão' })
  await expect(spin).toBeVisible()
  await spin.press('Enter')
  const recent = page.locator('.latest .entry-row').filter({ hasText: 'Projeto freelance' })
  await recent.hover()
  const active = page.locator('.plot-point[data-active="true"]')
  await expect(active).toHaveAttribute('data-focus-key', 'point-2026-12-10')
  await active.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-focus-key="point-2026-12-08"]').first()).toBeFocused()
  await page.getByRole('button', { name: 'Ver todas' }).click()
  await expect(page.locator('.compact-band')).toBeVisible()
  await spin.click()
  const row = page.getByRole('button', { name: /Mercado/ })
  await row.hover()
  await expect(row.locator('.amount-ink')).toHaveCSS('stroke-dashoffset', '0px')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(spin).toBeHidden()
  await expect(row).toHaveCSS('animation-name', 'none')
  await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
})

test.describe('tela pequena', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  test('a demonstração preserva os dados e as oito URLs abrem sem WebGL', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
        apply(fn, el, args) {
          return args[0] === 'webgl2' ? null : Reflect.apply(fn, el, args)
        },
      })
    })
    const { id }: User = await (await page.request.post('/api/auth/demo')).json()
    try {
      for (const slug of [
        '',
        '/movimentacoes',
        '/contas',
        '/categorias',
        '/orcamentos',
        '/recorrencias',
        '/relatorios',
        '/perfil',
      ]) {
        await page.goto('/app' + slug + '?mes=2026-12')
        await expect(page.locator('.workspace')).toHaveAttribute('data-view', slug.slice(1) || 'inicio')
        await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'off')
        await expect(page.getByRole('button', { name: 'Nova movimentação' })).toBeEnabled()
        if (!slug) await expect(page.locator('[data-renderer=fallback]')).toBeVisible()
        if (slug === '/movimentacoes') await expect(page.getByText('6 registros')).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
      }
      await page.getByRole('button', { name: 'Abrir menu' }).tap()
      await page.getByRole('link', { name: 'Visão geral' }).tap()
      await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
    } finally {
      await prisma.user.deleteMany({ where: { id, email: { endsWith: '@demo.fintrack.invalid' } } })
    }
  })
})
