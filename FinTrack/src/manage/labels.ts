import type { AccountType, Frequency, Kind } from '../../shared/types'

export const accountTypes: Record<AccountType, string> = {
  CHECKING: 'Conta corrente',
  SAVINGS: 'Poupança',
  CASH: 'Dinheiro',
  INVESTMENT: 'Investimento',
  OTHER: 'Outra',
}

export const frequencies: Record<Frequency, string> = {
  WEEKLY: 'Semanal',
  MONTHLY: 'Mensal',
  YEARLY: 'Anual',
}

export const entryTypes: Record<Kind, string> = {
  EXPENSE: 'Despesa',
  INCOME: 'Receita',
  TRANSFER: 'Transferência',
}

export const iconLabels: Record<string, string> = {
  'shopping-cart': 'Mercado',
  car: 'Transporte',
  laptop: 'Tecnologia',
  clapperboard: 'Cinema',
  house: 'Moradia',
  utensils: 'Alimentação',
  'heart-pulse': 'Saúde',
  'shopping-bag': 'Compras',
  music: 'Música',
  wallet: 'Carteira',
  'book-open': 'Educação',
  briefcase: 'Trabalho',
  gift: 'Presente',
  'circle-dollar-sign': 'Dinheiro',
  coffee: 'Café',
  tag: 'Etiqueta',
  plane: 'Viagem',
  'briefcase-business': 'Negócios',
  'trending-up': 'Investimentos',
  plus: 'Adicional',
  'graduation-cap': 'Estudos',
  ellipsis: 'Outros',
}

export const colors: Record<string, string> = {
  '#B69BFF': 'Lilás',
  '#B9B8CC': 'Cinza lavanda',
  '#8154CB': 'Roxo',
  '#FF5599': 'Rosa',
  '#CB6350': 'Coral',
  '#C98726': 'Dourado',
  '#CE69CB': 'Orquídea',
  '#379BD9': 'Celeste',
  '#3874BC': 'Azul',
  '#625F9C': 'Índigo',
}
