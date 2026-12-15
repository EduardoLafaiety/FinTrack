import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 900 } })

test('as três notas terminam a entrada mesmo ao parar no início da seção', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const notes = page.locator('.feature-notes article')
  await notes.first().evaluate((element) => {
    window.scrollBy({ top: element.getBoundingClientRect().top - innerHeight + 115, behavior: 'instant' })
  })
  await expect(page.locator('.feature-notes article[data-in-view]')).toHaveCount(3)
  const position = await page.evaluate(() => scrollY)
  for (const note of await notes.all()) {
    await expect(note).toHaveCSS('clip-path', 'none')
    await expect(note.locator('h3')).toHaveCSS('opacity', '1')
    await expect(note.locator('p')).toHaveCSS('opacity', '1')
    expect(await note.evaluate((element) => getComputedStyle(element, '::after').content)).toBe('none')
  }
  expect(await page.evaluate(() => scrollY)).toBe(position)
})

test('o menu tem prévias, saída por Esc e uma simulação reversível de R$ 50', async ({ page }) => {
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Abrir menu' })
  await open.press('Enter')
  const menu = page.getByRole('dialog')
  await menu.getByRole('link', { name: 'Experimente' }).focus()
  await expect(menu).toContainText('Uma despesa de R$ 50 muda o quê?')
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await expect(open).toBeFocused()
  await open.click()
  await menu.getByRole('link', { name: 'Experimente' }).press('Enter')
  await expect(page).toHaveURL(/#demonstracao$/)
  const preview = page.locator('#demonstracao')
  await expect(preview).toContainText('R$ 120,00')
  await expect(preview).toContainText('R$ 480,00')
  await preview.getByRole('button', { name: 'Registrar R$ 50' }).click()
  await expect(preview).toContainText('R$ 70,00')
  await expect(preview).toContainText('R$ 530,00')
  await preview.getByRole('button', { name: 'Confira o mês' }).click()
  await expect(preview).toContainText('R$ 4.370,00')
  await preview.getByRole('button', { name: 'Desfazer despesa' }).click()
  await expect(preview).toContainText('R$ 4.420,00')
  await page.getByText('Como registro uma transferência?').press('Enter')
  await expect(page.getByText(/O FinTrack não envia dinheiro/)).toBeVisible()
})

test('a capa sem a faixa inferior mantém o cartão e a pausa acessíveis pelo teclado', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-renderer]')).toBeVisible()
  await expect(page.getByText('Role para explorar', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^(Revelar|Ocultar)$/i })).toHaveCount(0)
  const card = page.getByRole('button', { name: 'Girar a moeda e iluminar o cartão' })
  await page.getByRole('button', { name: 'Entrar', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(card).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Space')
  await expect(card).toBeFocused()
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await page.getByRole('button', { name: 'Pausar animações' }).press('Enter')
  await page.reload()
  await expect(page.locator('main')).toHaveAttribute('data-motion', 'off')
  await page.locator('header').getByRole('link', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL('/cadastro')
  await expect(page.getByLabel('Nome', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Entrar' }).click()
  await expect(page).toHaveURL('/entrar')
  await expect(page.getByLabel('E-mail')).toBeVisible()
})

test('o toque só captura o giro no modo explícito e a página continua acessível sem WebGL', async ({
  browser,
}) => {
  const page = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  try {
    await page.addInitScript(() => {
      const context = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = new Proxy(context, {
        apply(fn, element, args) {
          return String(args[0]).includes('webgl') ? null : Reflect.apply(fn, element, args)
        },
      })
    })
    await page.goto('/')
    await expect(page.locator('[data-renderer=fallback]')).toBeVisible()
    const object = page.locator('[data-studio]')
    await expect(object).toHaveCSS('touch-action', 'auto')
    await page.getByRole('button', { name: 'Explorar 3D' }).tap()
    await expect(object).toHaveCSS('touch-action', 'none')
    await page.getByRole('button', { name: 'Sair do 3D' }).tap()
    await expect(object).toHaveCSS('touch-action', 'auto')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('main')).toHaveAttribute('data-motion', 'off')
    await expect(page.getByRole('button', { name: /^(Revelar|Ocultar)$/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
    await page.locator('header').getByRole('link', { name: 'Entrar' }).tap()
    await expect(page.getByRole('button', { name: 'Explorar demo' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  } finally {
    await page.close()
  }
})
