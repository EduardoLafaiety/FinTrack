import { useLayoutEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  BookOpen,
  Briefcase,
  BriefcaseBusiness,
  Car,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Clapperboard,
  Coffee,
  Ellipsis,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Laptop,
  LoaderCircle,
  Music,
  Plane,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { Category } from '../shared/types'
import { connectSpectrum, spectrum } from './scene/spectrum'

export { money } from './manage/money'
export const date = (day: string) => day.split('-').reverse().join('/')
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date())
export const months = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
export const monthLabel = (month: string) => months[Number(month.slice(5)) - 1] + ' ' + month.slice(0, 4)

export const categoryIcons: Record<string, LucideIcon> = {
  'shopping-cart': ShoppingCart,
  car: Car,
  laptop: Laptop,
  clapperboard: Clapperboard,
  house: House,
  utensils: Utensils,
  'heart-pulse': HeartPulse,
  'shopping-bag': ShoppingBag,
  music: Music,
  wallet: Wallet,
  'book-open': BookOpen,
  briefcase: Briefcase,
  gift: Gift,
  'circle-dollar-sign': CircleDollarSign,
  coffee: Coffee,
  tag: Tag,
  plane: Plane,
  'briefcase-business': BriefcaseBusiness,
  'trending-up': TrendingUp,
  plus: Plus,
  'graduation-cap': GraduationCap,
  ellipsis: Ellipsis,
}

export function CategoryIcon({ category }: { category: Category }) {
  const Icon = Object.hasOwn(categoryIcons, category.icon) ? categoryIcons[category.icon] : Tag
  return (
    <span
      className="category-icon"
      style={{
        background: category.color + '29',
        color: 'color-mix(in srgb, ' + category.color + ' 68%, var(--paper))',
      }}
    >
      <Icon size={19} />
    </span>
  )
}

const logoColors = spectrum.map((color) => `color-mix(in srgb, ${color}, var(--logo-tint))`).join(', ')

function lightBrand(element: HTMLSpanElement | null) {
  if (!element) return
  element.style.setProperty('--logo-colors', logoColors)
  return connectSpectrum(element, (phase) => element.style.setProperty('--logo-phase', phase.toFixed(4)))
}

export function Brand() {
  return (
    <span ref={lightBrand} className="brand">
      FinTrack
    </span>
  )
}

export function Loading() {
  return (
    <div role="status" className="loading">
      <LoaderCircle className="spin" size={22} />
      Carregando…
    </div>
  )
}

export function Retry({ retry, message }: { retry: () => void; message: string }) {
  return (
    <div role="alert" className="empty panel">
      <p>{message}</p>
      <button className="btn" onClick={retry}>
        Tentar novamente
      </button>
    </div>
  )
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: ReactNode
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  // Fecha antes de remover o elemento do DOM para restaurar o foco no botão de origem.
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const focus = dialog.querySelector<HTMLElement>(
      '[data-focus], input:not([type=radio]):not([type=hidden]), select',
    )
    focus?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      aria-labelledby={id}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
    >
      <div className="dialog-body">
        <div className="section-head">
          <h2 id={id}>{title}</h2>
          <button type="button" aria-label="Fechar" onClick={onClose} className="icon-btn">
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function MonthPicker({
  month,
  current,
  onChange,
}: {
  month: string
  current: string
  onChange: (value: string) => void
}) {
  const shift = (by: number) => {
    const [y, m] = month.split('-').map(Number)
    onChange(new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7))
  }
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  const trigger = useRef<HTMLButtonElement>(null)
  const select = (value: string) => {
    onChange(value)
    setOpen(false)
    trigger.current?.focus()
  }
  return (
    <div
      className="month-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <button
        className="icon-btn"
        aria-label="Mês anterior"
        disabled={month === '1900-01'}
        onClick={() => shift(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        className="month-label"
        ref={trigger}
        aria-expanded={open}
        onClick={() => {
          setYear(Number(month.slice(0, 4)))
          setOpen(!open)
        }}
      >
        {monthLabel(month)}
      </button>
      <button
        className="icon-btn"
        aria-label="Próximo mês"
        disabled={month === '2099-12'}
        onClick={() => shift(1)}
      >
        <ChevronRight />
      </button>
      {open && (
        <div className="calendar panel">
          <div className="section-head">
            <button
              className="icon-btn"
              aria-label="Ano anterior"
              disabled={year <= 1900}
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft />
            </button>
            <b>{year}</b>
            <button
              className="icon-btn"
              aria-label="Próximo ano"
              disabled={year >= 2099}
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="month-grid">
            {months.map((name, i) => {
              const value = year + '-' + String(i + 1).padStart(2, '0')
              return (
                <button
                  key={name}
                  aria-label={name}
                  aria-pressed={month === value}
                  onClick={() => select(value)}
                >
                  {name.slice(0, 3)}
                </button>
              )
            })}
          </div>
          <button className="btn quiet small" onClick={() => select(current)}>
            Mês atual
          </button>
        </div>
      )}
    </div>
  )
}
