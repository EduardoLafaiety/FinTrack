import type { Category } from '../../shared/types.js'

export const defaultCategories: Omit<Category, 'id' | 'archived'>[] = [
  { type: 'INCOME', name: 'Salário', icon: 'briefcase-business', color: '#D2FF00' },
  { type: 'INCOME', name: 'Freelance', icon: 'laptop', color: '#B4B8A5' },
  { type: 'INCOME', name: 'Rendimentos', icon: 'trending-up', color: '#C98726' },
  { type: 'INCOME', name: 'Outras receitas', icon: 'plus', color: '#8154CB' },
  { type: 'EXPENSE', name: 'Moradia', icon: 'house', color: '#B4B8A5' },
  { type: 'EXPENSE', name: 'Alimentação', icon: 'shopping-cart', color: '#FF5599' },
  { type: 'EXPENSE', name: 'Transporte', icon: 'car', color: '#C98726' },
  { type: 'EXPENSE', name: 'Lazer', icon: 'clapperboard', color: '#D2FF00' },
  { type: 'EXPENSE', name: 'Saúde', icon: 'heart-pulse', color: '#8154CB' },
  { type: 'EXPENSE', name: 'Compras', icon: 'shopping-bag', color: '#4D926E' },
  { type: 'EXPENSE', name: 'Educação', icon: 'graduation-cap', color: '#23888F' },
  { type: 'EXPENSE', name: 'Outras despesas', icon: 'ellipsis', color: '#625F9C' },
]
