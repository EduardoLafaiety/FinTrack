import assert from 'node:assert/strict'
import { test } from 'node:test'
import { money, moneyInput, parseMoney } from '../src/manage/money.js'

test('formata frações negativas e o limite exato de centavos em BRL', () => {
  assert.equal(money(-1), '-R$\u00a00,01')
  assert.equal(money(Number.MAX_SAFE_INTEGER), 'R$\u00a090.071.992.547.409,91')
})

test('converte o valor digitado para centavos sem arredondar frações de centavo', () => {
  const cases = [
    ['0,01', 1],
    ['0,1', 10],
    ['0,29', 29],
    ['1.234,56', 123456],
    ['1234.56', 123456],
    ['R$ 12,34', 1234],
    ['1234', 123400],
    ['-45,89', -4589],
    ['0', 0],
  ] as const
  for (const [input, cents] of cases) {
    assert.equal(parseMoney(input), cents, input)
  }
  for (const input of ['', ' ', '0,009', '1,99,00', 'abc', 'Infinity', '1e3', '9999999999999999']) {
    assert.equal(parseMoney(input), null, input)
  }
})

test('editar e reenviar um valor mantém todos os centavos no intervalo aceito pela API', () => {
  for (const cents of [-99_999_999_999, -123_456, -1, 0, 1, 10, 100, 12_345, 99_999_999_999]) {
    assert.equal(parseMoney(moneyInput(cents)), cents)
  }
})
