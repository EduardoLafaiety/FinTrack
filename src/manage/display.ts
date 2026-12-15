import { money } from './money'

export function visibleAmount(cents: number, hidden: boolean) {
  return hidden ? 'R$ ••••••' : money(cents)
}
