import { useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import type { Kind } from '../../shared/types'
import type { Editor, ManageProps } from '../model'
import { api, ApiException } from '../api'
import { date, Modal, monthLabel } from '../ui'
import { RgbStroke } from '../scene/RgbStroke'
import { EditorFields, missingItem } from './EditorFields'
import { Field, type Errors, readFields } from './fields'
import { entryTypes } from './labels'
import { visibleAmount } from './display'
import './editor.css'

const entities = {
  transaction: ['transactions', 'Nova movimentação', 'Editar movimentação', 'Movimentação salva.'],
  category: ['categories', 'Nova categoria', 'Editar categoria', 'Categoria salva.'],
  account: ['accounts', 'Nova conta', 'Editar conta', 'Conta salva.'],
  recurrence: ['recurrences', 'Nova recorrência', 'Editar recorrência', 'Recorrência salva.'],
  budget: ['budgets', 'Novo orçamento', 'Editar orçamento', 'Orçamento salvo.'],
}

interface Confirmation {
  title: string
  prompt: ReactNode
  button: string
  success: string
  submit: () => Promise<void>
}

function quoted(value: string) {
  return <span className="verbatim">“{value}”</span>
}

function confirmation(
  editor: Editor,
  path: string,
  removing: boolean,
  hidden: boolean,
  replacementId: string,
): Confirmation | undefined {
  if (!editor.item) return
  const amountText = (value: number) => visibleAmount(value, hidden)
  if (removing && editor.kind === 'category') {
    return {
      title: 'Excluir categoria?',
      prompt: (
        <>
          {quoted(editor.item.name)} será excluída. Se estiver em uso, escolha outra categoria para
          receber suas movimentações, orçamentos e recorrências.
        </>
      ),
      button: 'Excluir',
      success: 'Categoria excluída.',
      submit: () => api(path, 'DELETE', replacementId ? { replacementId } : {}),
    }
  }
  if (removing && (editor.kind === 'budget' || editor.kind === 'transaction')) {
    const budget = editor.kind === 'budget'
    const prompt =
      editor.kind === 'budget'
        ? 'O limite de ' +
          amountText(editor.item.limit) +
          ' (' +
          monthLabel(editor.item.month) +
          ') será removido. As despesas serão mantidas.'
        : (
          <>
            {quoted(editor.item.description || 'Transferência')} de {amountText(editor.item.amount)} em{' '}
            {date(editor.item.date)} será removida do histórico. Esta ação é permanente.
          </>
        )
    return {
      title: budget ? 'Excluir orçamento?' : 'Excluir movimentação?',
      prompt,
      button: 'Excluir',
      success: budget ? 'Orçamento excluído.' : 'Movimentação excluída.',
      submit: () => api(path, 'DELETE'),
    }
  }
  if (editor.kind === 'recurrence') {
    const { description, type, amount, categoryId, accountId, nextDate, frequency, paused } = editor.item
    if (editor.action === 'confirm') {
      return {
        title: 'Confirmar ocorrência?',
        prompt: (
          <>
            {entryTypes[type]} de {amountText(amount)} em {date(nextDate)} para {quoted(description)}.
            A movimentação entrará no saldo e no histórico.
          </>
        ),
        button: 'Confirmar',
        success: 'Ocorrência confirmada.',
        submit: () => api(path + '/confirm', 'POST', { date: nextDate }),
      }
    }
    if (editor.action === 'toggle') {
      return {
        title: paused ? 'Retomar recorrência?' : 'Pausar recorrência?',
        prompt: paused ? (
          <>{quoted(description)} voltará à agenda com vencimento em {date(nextDate)}.</>
        ) : (
          <>{quoted(description)} sairá da agenda. As movimentações já confirmadas serão mantidas.</>
        ),
        button: paused ? 'Retomar' : 'Pausar',
        success: paused ? 'Recorrência retomada.' : 'Recorrência pausada.',
        submit: () =>
          api(path, 'PUT', {
            description,
            type,
            amount,
            categoryId,
            accountId,
            nextDate,
            frequency,
            paused: !paused,
          }),
      }
    }
  }
  if ((editor.kind === 'account' || editor.kind === 'category') && editor.action === 'toggle') {
    const { archived, name, type } = editor.item
    const data =
      editor.kind === 'account'
        ? { initialBalance: editor.item.initialBalance }
        : { icon: editor.item.icon, color: editor.item.color }
    const entity = editor.kind === 'account' ? 'conta' : 'categoria'
    return {
      title: (archived ? 'Restaurar ' : 'Arquivar ') + entity + '?',
      prompt: archived ? (
        <>{quoted(name)} voltará a aparecer em novos lançamentos. As recorrências pausadas continuarão em pausa.</>
      ) : (
        <>
          {quoted(name)} sairá das opções para novos lançamentos. As recorrências vinculadas serão pausadas.{' '}
          {editor.kind === 'account'
            ? 'O histórico e o saldo consolidado serão mantidos.'
            : 'O histórico será mantido.'}
        </>
      ),
      button: archived ? 'Restaurar' : 'Arquivar',
      success: archived ? 'Item restaurado.' : 'Item arquivado.',
      submit: () => api(path, 'PUT', { name, type, ...data, archived: !archived }),
    }
  }
}

function body(editor: Editor, values: Record<string, string | number>) {
  if (editor.kind === 'transaction') {
    return { ...values, destinationId: values.destinationId ?? null, categoryId: values.categoryId ?? null }
  }
  if (editor.item && (editor.kind === 'account' || editor.kind === 'category')) {
    return { ...values, archived: editor.item.archived }
  }
  if (editor.item && editor.kind === 'recurrence') return { ...values, paused: editor.item.paused }
  return values
}

function EditorDialog(props: ManageProps & { editor: Editor }) {
  const { editor, close, saved, open } = props
  const [type, setType] = useState<Kind>(
    (editor.kind === 'transaction' || editor.kind === 'recurrence') && editor.item
      ? editor.item.type
      : 'EXPENSE',
  )
  const [pending, setPending] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [replacementId, setReplacementId] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [error, setError] = useState('')
  const [resource, createTitle, editTitle, success] = entities[editor.kind]
  const path = '/' + resource + (editor.item ? '/' + editor.item.id : '')
  const confirm = confirmation(editor, path, removing, props.hidden, replacementId)
  const transaction = editor.kind === 'transaction' ? editor.item : undefined
  const category = editor.kind === 'category' && removing ? editor.item : undefined
  const replacements = category
    ? props.categories.filter(
        (item) => item.id !== category.id && !item.archived && item.type === category.type,
      )
    : []
  const accountName = (id: string) => props.accounts.find((item) => item.id === id)?.name
  const sign = transaction?.type === 'INCOME' ? '+ ' : transaction?.type === 'EXPENSE' ? '− ' : ''
  const title = transaction ? (
    <span className="transaction-heading verbatim">{transaction.description || 'Transferência'}</span>
  ) : editor.item ? (
    editTitle
  ) : (
    createTitle
  )
  const missing = missingItem(props, type)
  const canDelete =
    editor.item && (editor.kind === 'budget' || editor.kind === 'transaction' || editor.kind === 'category')
  const showFields = !confirm || removing

  // A resposta pode chegar antes de o React exibir o erro e reabilitar o formulário.
  useLayoutEffect(() => {
    if (!pending && Object.keys(errors).length) {
      document.querySelector<HTMLElement>('dialog[open] [aria-invalid=true]:enabled')?.focus()
    }
  }, [errors, pending])

  function invalid(fields: Errors, message: string) {
    setErrors(fields)
    setError(message)
  }

  async function run(request: () => Promise<void>, message: string, month?: string) {
    if (pending) return
    setPending(true)
    setError('')
    setErrors({})
    try {
      await request()
      saved(message, month)
    } catch (err) {
      invalid(
        err instanceof ApiException ? err.fields : {},
        err instanceof Error ? err.message : 'Tente novamente.',
      )
    } finally {
      setPending(false)
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (missing || pending || confirm) return
    const { values, errors: validation } = readFields(event.currentTarget)
    if (Object.keys(validation).length) {
      return invalid(validation, 'Confira os campos indicados.')
    }
    const month = editor.kind === 'budget' ? String(values.month) : undefined
    void run(() => api(path, editor.item ? 'PUT' : 'POST', body(editor, values)), success, month)
  }

  function toggleRemoval() {
    setRemoving(!removing)
    setError('')
    setErrors({})
    setReplacementId('')
    if (removing)
      requestAnimationFrame(() => document.querySelector<HTMLElement>('dialog .editor-remove')?.focus())
  }

  return (
    <Modal
      title={confirm?.title ?? title}
      onClose={() => {
        if (!pending) close()
      }}
    >
      {showFields && (
        <div hidden={removing} className={transaction ? 'transaction-detail' : undefined}>
          {transaction && (
            <div className="transaction-context" tabIndex={-1} data-focus>
              <strong className={'transaction-value' + (transaction.type === 'INCOME' ? ' positive' : '')}>
                {sign}
                {visibleAmount(transaction.amount, props.hidden)}
              </strong>
              <p>
                <span className="verbatim">
                  {accountName(transaction.accountId)}
                  {transaction.destinationId && <> → {accountName(transaction.destinationId)}</>}
                </span>{' '}
                · {date(transaction.date)}
              </p>
              <svg className="detail-ink" viewBox="0 0 400 2" preserveAspectRatio="none" aria-hidden="true">
                <RgbStroke period={400} tips={[[0, 1, 18], [400, 1, 46]]}>
                  <path d="M0 1H400" strokeWidth="2" />
                </RgbStroke>
              </svg>
            </div>
          )}
          <form className="form" noValidate onSubmit={save}>
            <fieldset className="editor-inputs" disabled={pending}>
              <EditorFields
                {...props}
                errors={errors}
                type={type}
                missing={!!missing}
                select={(kind) => {
                  setType(kind)
                  setErrors({})
                  setError('')
                }}
              />
            </fieldset>
            {missing && (
              <div className="editor-prerequisite" role="status">
                <p>
                  {missing === 'category'
                    ? 'Cadastre uma categoria de ' + entryTypes[type].toLowerCase() + ' para continuar.'
                    : missing === 'second'
                      ? 'Para transferir, você precisa de duas contas ativas.'
                      : 'Cadastre uma conta para começar.'}
                </p>
                <button
                  type="button"
                  className="btn small"
                  onClick={() => open({ kind: missing === 'category' ? 'category' : 'account' })}
                >
                  {missing === 'category' ? 'Nova categoria' : 'Nova conta'}
                </button>
              </div>
            )}
            {!removing && error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions editor-actions">
              {canDelete && (
                <button
                  type="button"
                  className="btn quiet editor-remove"
                  disabled={pending}
                  onClick={toggleRemoval}
                >
                  <Trash2 size={17} aria-hidden />
                  Excluir
                </button>
              )}
              <button type="button" className="btn" onClick={close} disabled={pending}>
                Cancelar
              </button>
              {!missing && (
                <button className="btn primary" disabled={pending}>
                  {pending ? 'Salvando…' : 'Salvar'}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
      {confirm && (
        <div className="form">
          <p className="editor-prompt">{confirm.prompt}</p>
          {category && (
            <Field name="replacementId" errors={errors} label="Transferir vínculos para">
              {(attr) => (
                <select
                  {...attr}
                  className={replacementId ? 'verbatim' : undefined}
                  value={replacementId}
                  onChange={(event) => {
                    setReplacementId(event.target.value)
                    setError('')
                    setErrors({})
                  }}
                >
                  <option value="">Se não houver vínculos</option>
                  {replacements.map((item) => (
                    <option key={item.id} value={item.id} className="verbatim">
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          {category && !replacements.length && (
            <p className="editor-help">
              Para transferir vínculos, crie ou restaure outra categoria do mesmo tipo.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button
              type="button"
              className="btn"
              autoFocus
              disabled={pending}
              onClick={removing ? toggleRemoval : close}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={removing ? 'btn danger' : 'btn primary'}
              disabled={pending}
              onClick={() => void run(confirm.submit, confirm.success)}
            >
              {pending ? 'Aguarde…' : confirm.button}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}

export function Dialog(props: ManageProps) {
  const { editor } = props
  if (!editor) return null
  return <EditorDialog key={editor.kind + editor.item?.id} {...props} editor={editor} />
}
