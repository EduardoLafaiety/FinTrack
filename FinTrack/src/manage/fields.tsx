import { useId, useState, type ReactNode } from 'react'
import { Check, Tag, Eye, EyeOff } from 'lucide-react'
import type { Account, Category, Kind } from '../../shared/types'
import { categoryIcons } from '../ui'
import { colors, entryTypes, iconLabels } from './labels'
import { moneyInput, parseMoney } from './money'

export type Errors = Record<string, string>

export function readFields(form: HTMLFormElement) {
  const values: Record<string, string | number> = {}
  const errors: Errors = {}

  // Um select com a opção inicial desativada não aparece em FormData.
  for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(':required')) {
    if (!input.value.trim()) errors[input.name] = 'Preencha este campo.'
    else if (input.validity.rangeOverflow) errors[input.name] = 'Use a data de hoje ou uma data anterior.'
    else if (!input.validity.valid) errors[input.name] = 'Confira o valor informado.'
  }

  for (const [name, raw] of new FormData(form)) {
    const value = String(raw).trim()
    if (errors[name]) continue
    if (['amount', 'limit', 'initialBalance'].includes(name)) {
      const cents = parseMoney(value)
      if (cents === null) errors[name] = 'Use um valor em reais, como 125,90.'
      else if (Math.abs(cents) > 99_999_999_999) errors[name] = 'O valor máximo é R$ 999.999.999,99.'
      else if (name !== 'initialBalance' && cents <= 0) errors[name] = 'O valor precisa ser maior que zero.'
      else values[name] = cents
    } else {
      values[name] = value
    }
  }
  if (values.destinationId && values.destinationId === values.accountId) {
    errors.destinationId = 'Escolha uma conta diferente da origem.'
  }
  return { errors, values }
}

type FieldProps = { name: string; label: string; errors: Errors }

export function Field({
  name,
  label,
  errors,
  children,
}: FieldProps & {
  children: (props: {
    id: string
    name: string
    'aria-invalid': boolean
    'aria-describedby'?: string
  }) => ReactNode
}) {
  const id = useId()
  const error = errors[name]
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ name, id, 'aria-invalid': !!error, 'aria-describedby': error ? id + '-error' : undefined })}
      {error && (
        <span className="field-error" id={id + '-error'}>
          {error}
        </span>
      )}
    </div>
  )
}

export function MoneyField({
  cents,
  concealed,
  ...props
}: FieldProps & { cents?: number; concealed?: boolean }) {
  const [shown, setShown] = useState(false)
  const hideable = concealed && cents !== undefined
  const hidden = hideable && !shown
  return (
    <Field {...props}>
      {(attr) => (
        <div className="editor-money">
          <input
            {...attr}
            autoComplete="off"
            type={hidden ? 'password' : 'text'}
            inputMode={props.name === 'initialBalance' ? 'text' : 'decimal'}
            required
            placeholder="0,00"
            maxLength={24}
            defaultValue={moneyInput(cents)}
            onFocus={(event) => {
              if (event.target.value === '0,00') event.target.select()
            }}
          />
          {hideable && (
            <button
              className="icon-btn"
              type="button"
              aria-label={hidden ? 'Mostrar valor' : 'Ocultar valor'}
              onClick={() => setShown(!shown)}
            >
              {hidden ? <Eye size={18} aria-hidden /> : <EyeOff size={18} aria-hidden />}
            </button>
          )}
        </div>
      )}
    </Field>
  )
}

export function ItemField({
  items,
  selected,
  ...props
}: FieldProps & {
  items: Array<Account | Category>
  selected?: string
}) {
  return (
    <Field {...props}>
      {(attr) => (
        <select
          {...attr}
          className="verbatim"
          defaultValue={selected ?? (items.length === 1 ? items[0].id : '')}
          required
        >
          <option value="" disabled>
            Selecione
          </option>
          {items.map((item) => (
            <option key={item.id} value={item.id} className="verbatim">
              {item.name}
              {item.archived && ' (Arquivada)'}
            </option>
          ))}
        </select>
      )}
    </Field>
  )
}

export function TypePicker({
  value,
  select,
  transfer = false,
}: {
  value: Kind
  select: (value: Kind) => void
  transfer?: boolean
}) {
  const kinds: Kind[] = transfer ? ['EXPENSE', 'INCOME', 'TRANSFER'] : ['EXPENSE', 'INCOME']
  return (
    <fieldset className="editor-type">
      <legend className="editor-sr">Tipo</legend>
      {kinds.map((kind) => (
        <label key={kind}>
          <input
            name="type"
            type="radio"
            value={kind}
            checked={kind === value}
            onChange={() => select(kind)}
          />
          <span>{entryTypes[kind]}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function Appearance({ item, errors }: { item?: Category; errors: Errors }) {
  const [icon, setIcon] = useState(item?.icon ?? 'tag')
  const [color, setColor] = useState(item?.color.toUpperCase() ?? Object.keys(colors)[0])
  const palette =
    item && !(item.color.toUpperCase() in colors)
      ? { [item.color.toUpperCase()]: 'Cor atual', ...colors }
      : colors
  const icons =
    item && !Object.hasOwn(categoryIcons, item.icon) ? { [item.icon]: Tag, ...categoryIcons } : categoryIcons
  return (
    <>
      <fieldset className="editor-swatch">
        <legend>Ícone</legend>
        {Object.entries(icons).map(([key, Icon]) => (
          <label key={key} title={iconLabels[key]}>
            <input
              name="icon"
              type="radio"
              value={key}
              aria-label={iconLabels[key] ?? key}
              checked={key === icon}
              onChange={() => setIcon(key)}
            />
            <span>
              <Icon size={19} aria-hidden />
            </span>
          </label>
        ))}
        {errors.icon && <div className="field-error">{errors.icon}</div>}
      </fieldset>
      <fieldset className="editor-swatch editor-palette">
        <legend>Cor</legend>
        {Object.entries(palette).map(([code, label]) => (
          <label key={code} title={label}>
            <input
              name="color"
              type="radio"
              value={code}
              aria-label={label}
              checked={code === color}
              onChange={() => setColor(code)}
            />
            <span style={{ background: code }}>{code === color && <Check size={17} aria-hidden />}</span>
          </label>
        ))}
        {errors.color && <div className="field-error">{errors.color}</div>}
      </fieldset>
    </>
  )
}
