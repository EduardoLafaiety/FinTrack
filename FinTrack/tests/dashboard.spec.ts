import { expect, test as base, type Page } from '@playwright/test'
import { cleanup } from './cleanup.js'
import type { User } from '../shared/types.js'

const test = base.extend<{ demo: Page }>({
  demo: async ({ page }, use) => {
    const failures: string[] = []
    page.on('pageerror', (e) => failures.push(e.message))
    await page.goto('/')
    await expect(page.locator('[data-renderer]')).toBeVisible()
    const response = page.waitForResponse('**/api/auth/demo')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    const user: User = await (await response).json()
    try {
      await expect(page.getByTestId('balance')).toHaveText('R$ 8.420,00')
      await use(page)
      expect(failures).toEqual([])
    } finally {
      await cleanup(user.id)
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
  const spin = page.getByRole('button', { name: 'Girar a moeda, movimentar a nota e iluminar o cartão' })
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
  await page.getByRole('button', { name: 'Ativar 3D' }).click()
  await expect(spin).toBeVisible()
  await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'on')
})

async function disableWebGL(page: Page) {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(fn, el, args) {
        return args[0] === 'webgl2' ? null : Reflect.apply(fn, el, args)
      },
    })
  })
}

test('a capa reativa o 3D sem WebGL e o painel preserva a preferência após recarregar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await disableWebGL(page)
  await page.goto('/')
  const art = page.locator('.opening-art')
  const objects = page.locator('[data-renderer=fallback] > div > div')
  const card = objects.first()
  const faces = objects.nth(1).locator('canvas')
  const bill = objects.last()
  await expect(art).toHaveAccessibleName('Ativar 3D')
  await expect(card).toHaveCSS('transform', /^matrix3d/)
  await expect(faces).toHaveCount(2)
  await expect(bill.locator('canvas')).toBeVisible()
  expect(await faces.evaluateAll((els) => {
    const [front, back] = els as HTMLCanvasElement[]
    return front.toDataURL() !== back.toDataURL()
  })).toBe(true)
  const resting = await card.evaluate((el) => getComputedStyle(el).transform)
  await expect(art.getByText('Ativar 3D')).toBeVisible()
  await art.press('Enter')
  await expect(art).toBeFocused()
  await expect(art).toHaveAccessibleName('Girar a moeda e iluminar o cartão')
  await art.hover({ position: { x: 30, y: 50 } })
  await expect(card).not.toHaveCSS('transform', resting)
  const beforeClick = await bill.evaluate((el) => getComputedStyle(el).transform)
  await art.click()
  await expect(bill).not.toHaveCSS('transform', beforeClick)

  const response = page.waitForResponse('**/api/auth/demo')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  const { id }: User = await (await response).json()
  try {
    const fan = page.locator('.fan-card').first()
    await page.getByRole('link', { name: 'Contas', exact: true }).click()
    await expect(fan).toHaveCSS('animation-name', 'open-fan')
    await page.reload()
    await expect(fan).toHaveCSS('animation-name', 'open-fan')
    await expect(page.getByRole('button', { name: 'Ativar 3D' })).toHaveCount(0)
    await page.getByRole('link', { name: 'Meu perfil', exact: true }).click()
    await page.getByRole('checkbox', { name: 'Reduzir movimento' }).check()
    await page.getByRole('button', { name: 'Salvar preferências' }).click()
    await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'off')
    await page.getByRole('link', { name: 'Contas', exact: true }).click()
    await expect(fan).toHaveCSS('animation-name', 'none')
    await page.reload()
    await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'off')
    await expect(fan).toHaveCSS('animation-name', 'none')
  } finally {
    await cleanup(id)
  }
})

test.describe('tela pequena', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
  test('a demonstração preserva os dados e as oito URLs abrem sem WebGL', async ({ page }) => {
    await disableWebGL(page)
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
      await cleanup(id)
    }
  })
})
