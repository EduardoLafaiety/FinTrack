import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 900 } })

function withoutWebGL() {
  const context = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = new Proxy(context, {
    apply(fn, element, args) {
      return String(args[0]).includes('webgl') ? null : Reflect.apply(fn, element, args)
    },
  })
}

test('o cartão acompanha o mouse fora da arte e cruza a borda sem salto', async ({ page }) => {
  await page.addInitScript(withoutWebGL)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  await page.goto('/')
  await page.evaluate(() => document.fonts.ready)
  const card = page.locator('[data-renderer=fallback] > div > div').first()
  await expect(card).toBeVisible()
  const edge = await page.locator('[data-studio]').evaluate((el) => el.getBoundingClientRect().left)
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 60000)))
  await page.clock.runFor(1200)

  // A normal da face mede a inclinação sem confundir posição, escala ou brilho com o giro.
  const normal = async (x: number, y: number) => {
    await page.mouse.move(x, y)
    await page.clock.runFor(320)
    return card.evaluate((el) => {
      const { m31, m32, m33 } = new DOMMatrix(getComputedStyle(el).transform)
      const length = Math.hypot(m31, m32, m33)
      return [m31 / length, m32 / length, m33 / length]
    })
  }
  const delta = (a: number[], b: number[]) => Math.hypot(...a.map((value, i) => value - b[i]))
  expect(delta(await normal(10, 10), await normal(10, 890))).toBeGreaterThan(0.14)
  const left = await normal(10, 450)
  const outside = await normal(edge - 2, 450)
  const inside = await normal(edge + 2, 450)
  expect(delta(left, outside)).toBeGreaterThan(0.08)
  expect(delta(outside, inside)).toBeLessThan(0.07)
  expect(delta(inside, await normal(1430, 450))).toBeGreaterThan(0.14)
})

test('a logo e a linha RGB acompanham o cartão e pausam com movimento reduzido', async ({ page }) => {
  await page.addInitScript(withoutWebGL)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install()
  await page.goto('/')
  const light = page.locator('[data-renderer=fallback] canvas').first()
  const line = page.locator('.orbit-front linearGradient')
  const brand = page.locator('.public-header .brand')
  const favicon = page.locator('link[rel="icon"]')
  await expect(favicon).toHaveCount(1)
  await expect(page.locator('.feature-notes h3').first()).toHaveText('Junte Suas Contas', { useInnerText: true })
  await expect(page.locator('.cover-type h1 em')).toHaveText('sob controle.', { useInnerText: true })
  await expect(page.locator('.features h2 em')).toHaveText('e sai.', { useInnerText: true })
  await expect(page.locator('.public-header .home')).toHaveAccessibleName('FinTrack')
  await expect(brand).toHaveCSS('background-clip', 'text')
  await expect(brand).toHaveCSS('background-image', /linear-gradient/)
  await expect(light).toBeAttached()
  await expect(page.locator('.orbit-front .rgb-stroke')).toHaveAttribute('mask', /^url\(#/)
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 60000)))
  const state = async () => ({
    card: await light.evaluate((el) => (el as HTMLCanvasElement).style.transform),
    line: await line.getAttribute('gradientTransform'),
    name: await brand.evaluate((el) => getComputedStyle(el).backgroundPositionX),
    symbol: await brand.evaluate((el) => getComputedStyle(el, '::before').backgroundPositionX),
    favicon: await favicon.getAttribute('href'),
  })
  const before = await state()
  await page.clock.runFor(320)
  const after = await state()
  expect(after.card).not.toEqual(before.card)
  expect(after.line).not.toEqual(before.line)
  expect(after.name).not.toEqual(before.name)
  expect(after.symbol).toEqual(after.name)
  expect(before.favicon).toMatch(/^data:image\/png;/)
  expect(after.favicon).toMatch(/^data:image\/png;/)
  expect(after.favicon).not.toEqual(before.favicon)
  await expect(page).toHaveTitle('FinTrack')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('main')).toHaveAttribute('data-motion', 'off')
  await page.clock.runFor(160)
  const paused = await state()
  await page.clock.runFor(800)
  expect(await state()).toEqual(paused)
  await expect(page).toHaveTitle('FinTrack')
})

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
  await page.getByRole('button', { name: 'Pausar Animações', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: 'Retomar Animações', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.locator('main')).toHaveAttribute('data-motion', 'off')
  await page.locator('header').getByRole('link', { name: 'Criar Conta', exact: true }).click()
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
    await page.addInitScript(withoutWebGL)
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
    await page.getByText('Ativar 3D', { exact: true }).tap()
    await expect(page.locator('main')).toHaveAttribute('data-motion', 'on')
    await expect(object).toHaveCSS('touch-action', 'auto')
    await page.reload()
    await expect(page.getByRole('button', { name: 'Explorar 3D' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^(Revelar|Ocultar)$/i })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
    await page.locator('header').getByRole('link', { name: 'Entrar' }).tap()
    await expect(page.getByRole('button', { name: 'Explorar demo' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  } finally {
    await page.close()
  }
})
