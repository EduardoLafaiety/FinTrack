import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { prisma } from '../server/db.js'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('celular: confirmar uma recorrência, revisar o orçamento e preservar o extrato após arquivar', async ({
  page,
}) => {
  const email = 'mobile-' + randomUUID() + '@example.test'
  const dialog = page.getByRole('dialog')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const field = (name: string) => dialog.getByLabel(name, { exact: true })

  async function navigate(name: string) {
    await button('Abrir menu').tap()
    await dialog.getByRole('link', { name, exact: true }).tap()
    await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible()
    await expect(dialog).toBeHidden()
  }

  async function open(name: string) {
    await button(name).tap()
    await expect(dialog).toBeVisible()
    const fits = await dialog.evaluate(
      (element) =>
        element.scrollWidth <= element.clientWidth &&
        document.body.scrollWidth <= document.documentElement.clientWidth,
    )
    expect(fits, 'Largura da tela e do formulário ao abrir ' + name).toBe(true)
  }

  async function submit(name = 'Salvar') {
    await dialog.getByRole('button', { name, exact: true }).tap()
    await expect(dialog).toBeHidden()
  }

  try {
    await test.step('Começar sem contas e corrigir um nome repetido sem perder a digitação', async () => {
      await page.goto('/')
      await button('Abrir menu').tap()
      await dialog.getByRole('link', { name: 'Criar conta' }).tap()
      await expect(page).toHaveURL('/cadastro')
      await page.getByLabel('Nome', { exact: true }).fill('Conta de teste')
      await page.getByLabel('E-mail', { exact: true }).fill(email)
      await page.getByLabel('Senha', { exact: true }).fill(randomUUID())
      await button('Criar conta').tap()
      await expect(button('Criar primeira conta')).toBeVisible()
      await open('Nova movimentação')
      await dialog.getByRole('button', { name: 'Nova conta' }).tap()
      await field('Nome da conta').fill('Corrente')
      await field('Saldo inicial (R$)').fill('-15,00')
      await submit()
      await navigate('Contas')
      await open('Nova conta')
      await field('Nome da conta').fill('Corrente')
      await field('Saldo inicial (R$)').fill('5.000,88')
      await dialog.getByRole('button', { name: 'Salvar' }).click()
      await expect(dialog.getByRole('alert')).toBeVisible()
      await expect(field('Saldo inicial (R$)')).toHaveValue('5.000,88')
      await field('Nome da conta').fill('Reserva')
      await submit()
      await expect(button('Editar Reserva')).toBeVisible()
    })

    await test.step('Personalizar categoria e confirmar apenas o primeiro vencimento semanal', async () => {
      await navigate('Categorias')
      await open('Nova categoria')
      await field('Nome da categoria').fill('Turismo')
      await dialog.getByTitle('Viagem').tap()
      await dialog.getByTitle('Rosa').tap()
      await expect(dialog.getByRole('radio', { name: 'Viagem' })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Rosa' })).toBeChecked()
      await submit()
      await expect(button('Arquivar Turismo')).toBeVisible()
      await navigate('Recorrências')
      await open('Nova recorrência')
      await field('Valor (R$)').fill('55,60')
      await field('Descrição').fill('Ônibus')
      await field('Conta').selectOption({ label: 'Corrente' })
      await field('Categoria').selectOption({ label: 'Turismo' })
      await field('Frequência').selectOption({ label: 'Semanal' })
      await submit()
      await open('Confirmar Ônibus')
      await submit('Confirmar')
      await expect(page.getByText('Semanal', { exact: true })).toBeVisible()
      await expect(button('Confirmar Ônibus')).toHaveCount(0)
    })

    await test.step('Pausar, editar e retomar sem alterar o valor confirmado', async () => {
      await open('Pausar Ônibus')
      await submit('Pausar')
      await expect(button('Retomar Ônibus')).toBeVisible()
      await open('Editar Ônibus')
      await field('Frequência').selectOption({ label: 'Anual' })
      await field('Valor (R$)').fill('75,80')
      await submit()
      await open('Retomar Ônibus')
      await submit('Retomar')
      await expect(page.getByText('Anual', { exact: true })).toBeVisible()

      await navigate('Orçamentos')
      await open('Novo orçamento')
      await field('Categoria').selectOption({ label: 'Turismo' })
      await field('Limite (R$)').fill('55,60')
      await submit()
      await expect(page.getByText('Limite atingido')).toBeVisible()
      await open('Editar orçamento de Turismo')
      await field('Limite (R$)').fill('40')
      await submit()
      await expect(page.getByText('R$ 15,60 em excesso')).toBeVisible()
      await open('Editar orçamento de Turismo')
      await dialog.getByRole('button', { name: 'Excluir' }).click()
      await expect(dialog).toHaveAccessibleName('Excluir orçamento?')
      await submit('Excluir')
      await expect(page.getByText(/Nenhum orçamento neste mês/)).toBeVisible()
    })

    await test.step('Arquivar, verificar extrato e seletores e restaurar os vínculos', async () => {
      await navigate('Categorias')
      await open('Arquivar Turismo')
      await submit('Arquivar')
      await expect(page.getByText('Arquivadas (1)')).toBeVisible()
      await navigate('Contas')
      await open('Arquivar Corrente')
      await submit('Arquivar')
      await expect(button('Restaurar Corrente')).toBeVisible()
      await expect(page.getByRole('listitem').filter({ has: button('Restaurar Corrente') })).toContainText(
        '-R$ 70,60',
      )
      await button('Ver extrato de Corrente').tap()
      await expect(page.getByText('Extrato · Corrente (arquivada)')).toBeVisible()
      await expect(page.getByText('1 registro', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: /Ônibus/ })).toContainText('R$ 55,60')
      await open('Nova movimentação')
      await expect(field('Conta').getByRole('option', { name: /Corrente/ })).toHaveCount(0)
      await expect(field('Categoria').getByRole('option', { name: /Turismo/ })).toHaveCount(0)
      await page.keyboard.press('Escape')
      await navigate('Recorrências')
      await expect(page.getByText('Pausadas')).toBeVisible()
      await expect(button('Retomar Ônibus')).toHaveCount(0)
      await navigate('Categorias')
      await page.getByText('Arquivadas (1)').click()
      await open('Restaurar Turismo')
      await submit('Restaurar')
      await navigate('Contas')
      await open('Restaurar Corrente')
      await submit('Restaurar')
      await navigate('Recorrências')
      await open('Retomar Ônibus')
      await submit('Retomar')
      await expect(button('Pausar Ônibus')).toBeVisible()
    })

    await test.step('Transferir os vínculos de uma categoria em uso sem perder a despesa confirmada', async () => {
      await navigate('Categorias')
      await open('Editar Turismo')
      await dialog.getByRole('button', { name: 'Excluir' }).tap()
      await expect(dialog).toHaveAccessibleName('Excluir categoria?')
      await dialog.getByRole('button', { name: 'Excluir' }).tap()
      const replacement = field('Transferir vínculos para')
      await expect(replacement).toHaveAttribute('aria-invalid', 'true')
      await expect(replacement).toBeFocused()
      await replacement.selectOption({ label: 'Transporte' })
      await submit('Excluir')
      await expect(button('Ver movimentações de Transporte')).toBeVisible()
      await expect(button('Editar Turismo')).toHaveCount(0)
      await button('Ver movimentações de Transporte').tap()
      const row = page.getByRole('button', { name: /Ônibus/ })
      await expect(row).toContainText('R$ 55,60')
      await row.tap()
      await expect(dialog).toHaveAccessibleName('Ônibus')
      await expect(dialog).toHaveCSS('width', '390px')
      await expect(field('Categoria').locator('option:checked')).toHaveText('Transporte')
      await field('Descrição').fill('Ônibus expresso')
      await submit()
      await expect(page.getByRole('button', { name: /Ônibus expresso/ })).toBeVisible()
      await navigate('Recorrências')
      await open('Editar Ônibus')
      await expect(field('Categoria').locator('option:checked')).toHaveText('Transporte')
      await submit('Cancelar')
    })
  } finally {
    await prisma.user.deleteMany({ where: { email } })
  }
})
