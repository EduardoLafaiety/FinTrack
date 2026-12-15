import { expect, test } from '@playwright/test'
import { createServer } from 'vite'

test('a demonstração do Pages segue o movimento do sistema e preserva a escolha manual', async ({ page }) => {
  // O servidor padrão testa a aplicação completa. O segundo reproduz as rotas e o modo do Pages.
  const demo = await createServer({
    mode: 'pages',
    cacheDir: 'node_modules/.vite-pages',
    server: { host: '127.0.0.1', port: 5174, strictPort: false, hmr: false },
  })
  try {
    await demo.listen()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(demo.resolvedUrls!.local[0])
    const root = page.locator('html')
    const icon = page.locator('link[rel="icon"]')
    const activate = page.getByRole('button', { name: 'Ativar 3D' })
    await expect(root).toHaveAttribute('data-motion', 'off')
    await expect(icon).toHaveAttribute('href', /brand\.svg$/)
    await expect(activate).toBeVisible()
    await expect(page.locator('.public-header .brand')).toHaveCSS('background-image', /linear-gradient/)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(root).toHaveAttribute('data-motion', 'on')
    await expect(icon).toHaveAttribute('href', /^data:image\/png;/)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(root).toHaveAttribute('data-motion', 'off')
    await expect(icon).toHaveAttribute('href', /brand\.svg$/)

    const resume = page.getByRole('button', { name: 'Retomar Animações' })
    const pause = page.getByRole('button', { name: 'Pausar Animações' })
    await page.getByRole('button', { name: 'Abrir menu' }).press('Enter')
    await expect(resume).toHaveAccessibleDescription(/animações pausadas/i)
    await resume.press('Enter')
    await expect(pause).toBeFocused()
    await expect(root).toHaveAttribute('data-motion', 'on')
    await pause.press('Space')
    await expect(resume).toBeFocused()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.reload()
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page).toHaveURL(/#\/app/)
    await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'off')
    await expect(icon).toHaveAttribute('href', /brand\.svg$/)
    await activate.click()
    await expect(page.locator('.workspace')).toHaveAttribute('data-motion', 'on')
    await expect(icon).toHaveAttribute('href', /^data:image\/png;/)
    await expect(activate).toHaveCount(0)
  } finally {
    await demo.close()
  }
})
