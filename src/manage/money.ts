const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export function money(cents: number) {
  // Em somas grandes, a divisão em ponto flutuante pode perder o último centavo.
  const integer = brl.format(Math.trunc(cents / 100))
  return integer.slice(0, -2) + String(Math.abs(cents % 100)).padStart(2, '0')
}

/** Converte a entrada em centavos sem arredondar frações nem usar ponto flutuante. */
export function parseMoney(text: string): number | null {
  const input = text.trim().replace(/^(-?)\s*R\$\s*/i, '$1')
  const match = /^(-?)([1-9]\d{0,2}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?$/.exec(input)
  if (!match) return null

  const [, sign, whole, fraction = ''] = match
  if (whole.includes('.') && fraction && !input.includes(',')) return null
  const cents = Number(sign + whole.replaceAll('.', '') + fraction.padEnd(2, '0'))
  return Number.isSafeInteger(cents) ? cents || 0 : null
}

export function moneyInput(cents?: number) {
  if (cents === undefined) return ''
  const digits = String(Math.abs(cents)).padStart(3, '0')
  return (cents < 0 ? '-' : '') + digits.slice(0, -2) + ',' + digits.slice(-2)
}
