import type { Frequency } from '../shared/types.js'

const localDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function today() {
  return localDay.format(new Date())
}

// As colunas são DATE sem fuso. UTC serve apenas como representação interna
// de um dia civil e para aritmética de calendário, nunca para definir "hoje".
export const isoDay = (day: Date) => day.toISOString().slice(0, 10)
export const asDate = (day: string) => new Date(day + 'T00:00:00Z')

export function monthOffset(month: string, delta: number) {
  const date = asDate(month + '-01')
  date.setUTCMonth(date.getUTCMonth() + delta)
  return isoDay(date).slice(0, 7)
}

export function monthPeriod(month: string) {
  return { gte: asDate(month + '-01'), lt: asDate(monthOffset(month, 1) + '-01') }
}

export function followingDate(reference: string, current: string, frequency: Frequency) {
  const due = asDate(current)
  if (frequency === 'WEEKLY') {
    due.setUTCDate(due.getUTCDate() + 7)
  } else {
    // O dia 0 do mês seguinte é o último dia válido do mês de destino.
    const advance = frequency === 'MONTHLY' ? 1 : 12
    due.setUTCMonth(due.getUTCMonth() + advance + 1, 0)
    due.setUTCDate(Math.min(asDate(reference).getUTCDate(), due.getUTCDate()))
  }
  return isoDay(due)
}
