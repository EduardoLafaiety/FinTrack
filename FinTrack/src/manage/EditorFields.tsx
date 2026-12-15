import { useState } from 'react'
import type { Account, Category, Kind } from '../../shared/types'
import type { Editor, ManageProps } from '../model'
import { Appearance, Field, ItemField, MoneyField, TypePicker, type Errors } from './fields'
import { accountTypes, entryTypes, frequencies } from './labels'

interface Props extends ManageProps {
  editor: Editor
  errors: Errors
}

interface Choice {
  type: Kind
  select: (type: Kind) => void
  missing: boolean
}

function AccountFields({ item, errors, hidden }: { item?: Account; errors: Errors; hidden: boolean }) {
  return (
    <>
      <Field name="name" label="Nome da conta" errors={errors}>
        {(attr) => (
          <input
            {...attr}
            required
            maxLength={60}
            defaultValue={item?.name}
            placeholder="Ex. Conta principal"
          />
        )}
      </Field>
      <Field name="type" label="Tipo de conta" errors={errors}>
        {(attr) => (
          <select {...attr} defaultValue={item?.type}>
            {Object.entries(accountTypes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <MoneyField
        concealed={hidden && !!item}
        name="initialBalance"
        label="Saldo inicial (R$)"
        errors={errors}
        cents={item?.initialBalance ?? 0}
      />
      <p className="editor-help">
        Informe o saldo antes da primeira movimentação. Para um saldo negativo, use o sinal de menos.
      </p>
    </>
  )
}

function CategoryFields({ item, errors }: { item?: Category; errors: Errors }) {
  const [type, select] = useState<Kind>('EXPENSE')
  return (
    <>
      {item ? (
        <>
          <input type="hidden" name="type" value={item.type} />
          <p className="editor-help">Categoria de {entryTypes[item.type].toLowerCase()}</p>
        </>
      ) : (
        <TypePicker value={type} select={select} />
      )}
      <Field name="name" label="Nome da categoria" errors={errors}>
        {(attr) => (
          <input {...attr} required maxLength={60} defaultValue={item?.name} placeholder="Ex. Viagens" />
        )}
      </Field>
      <Appearance item={item} errors={errors} />
    </>
  )
}

function defaultDate(month: string, current: string) {
  if (month >= current.slice(0, 7)) return current
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10)
}

function FlowFields({
  editor,
  month,
  day,
  hidden,
  accounts,
  categories,
  errors,
  type,
  select,
  missing,
}: Props & Choice) {
  if (editor.kind !== 'transaction' && editor.kind !== 'recurrence') return null
  const { item } = editor
  const transfer = type === 'TRANSFER'
  const destination = editor.kind === 'transaction' ? editor.item?.destinationId : undefined
  const preferred =
    editor.kind === 'transaction' && accounts.find((a) => a.id === editor.accountId && !a.archived)
  const selected = item?.accountId ?? (preferred ? preferred.id : undefined)
  const choices = categories.filter((c) => c.type === type && (!c.archived || c.id === item?.categoryId))

  return (
    <>
      <TypePicker value={type} select={select} transfer={editor.kind === 'transaction'} />
      <div className="editor-flow" hidden={missing}>
        {transfer && (
          <p className="editor-help">
            Registre uma transferência já realizada entre suas contas. O FinTrack não envia dinheiro.
          </p>
        )}
        <div className="editor-pair">
          <MoneyField
            concealed={hidden}
            name="amount"
            label="Valor (R$)"
            errors={errors}
            cents={item?.amount}
          />
          {editor.kind === 'transaction' ? (
            <Field name="date" label="Data" errors={errors}>
              {(attr) => (
                <input
                  {...attr}
                  type="date"
                  required
                  max={day}
                  defaultValue={editor.item?.date ?? defaultDate(month, day)}
                />
              )}
            </Field>
          ) : (
            <Field name="frequency" label="Frequência" errors={errors}>
              {(attr) => (
                <select {...attr} defaultValue={editor.item?.frequency ?? 'MONTHLY'}>
                  {Object.entries(frequencies).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
        </div>
        <Field name="description" label={transfer ? 'Descrição (opcional)' : 'Descrição'} errors={errors}>
          {(attr) => (
            <input
              {...attr}
              required={!transfer}
              placeholder="Identifique a movimentação"
              maxLength={160}
              defaultValue={item?.description}
            />
          )}
        </Field>
        <div className="editor-pair">
          <ItemField
            name="accountId"
            label={transfer ? 'Conta de origem' : 'Conta'}
            selected={selected}
            items={accounts.filter((a) => !a.archived || a.id === item?.accountId)}
            errors={errors}
          />
          {transfer ? (
            <ItemField
              key="destination"
              name="destinationId"
              label="Conta de destino"
              selected={destination ?? undefined}
              items={accounts.filter((a) => !a.archived || a.id === destination)}
              errors={errors}
            />
          ) : (
            <ItemField
              key={type}
              name="categoryId"
              label="Categoria"
              items={choices}
              errors={errors}
              selected={item?.type === type ? (item.categoryId ?? undefined) : undefined}
            />
          )}
        </div>
        {editor.kind === 'recurrence' && (
          <>
            <Field name="nextDate" label="Próximo vencimento" errors={errors}>
              {(attr) => <input {...attr} type="date" required defaultValue={editor.item?.nextDate ?? day} />}
            </Field>
            <p className="editor-help">
              Confirme cada ocorrência a partir do vencimento para atualizar o saldo.
              {item && ' As movimentações já confirmadas serão mantidas.'}
            </p>
          </>
        )}
      </div>
    </>
  )
}

export function EditorFields({ type, select, missing, ...props }: Props & Choice) {
  const { editor, errors, categories, month } = props
  switch (editor.kind) {
    case 'account':
      return <AccountFields hidden={props.hidden} item={editor.item} errors={errors} />
    case 'category':
      return <CategoryFields item={editor.item} errors={errors} />
    case 'budget':
      if (missing) return null
      return (
        <>
          <Field name="month" label="Mês" errors={errors}>
            {(attr) => <input {...attr} type="month" required defaultValue={editor.item?.month ?? month} />}
          </Field>
          <ItemField
            name="categoryId"
            label="Categoria"
            errors={errors}
            selected={editor.item?.categoryId}
            items={categories.filter(
              (c) => c.type === 'EXPENSE' && (!c.archived || c.id === editor.item?.categoryId),
            )}
          />
          <MoneyField
            concealed={props.hidden}
            name="limit"
            label="Limite (R$)"
            errors={errors}
            cents={editor.item?.limit}
          />
          <p className="editor-help">
            O limite vale só para este mês. Todas as despesas da categoria entram no cálculo.
          </p>
        </>
      )
    case 'transaction':
    case 'recurrence':
      return <FlowFields {...props} type={type} select={select} missing={missing} />
  }
}

export function missingItem({ editor, accounts, categories }: ManageProps & { editor: Editor }, type: Kind) {
  if (editor.kind === 'transaction' || editor.kind === 'recurrence') {
    const active = accounts.filter((a) => !a.archived)
    if (!active.length && !editor.item) return 'account'
    if (type === 'TRANSFER') {
      const destination = editor.kind === 'transaction' && editor.item?.destinationId
      if (!destination && active.length < 2) return 'second'
      return null
    }
  } else if (editor.kind === 'budget') {
    type = 'EXPENSE'
  } else return null

  if (!categories.some((c) => c.type === type && (!c.archived || c.id === editor.item?.categoryId))) {
    return 'category'
  }
  return null
}
