import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeftRight,
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  CheckCircle2,
  CreditCard,
  FileText,
  House,
  Menu,
  Plus,
  RefreshCw,
  Tag,
  UserRound,
  X,
} from 'lucide-react'
import type { User, Summary, Account, Category, Budget, Recurrence, Entry, Filter } from '../shared/types'
import { api } from './api'
import { Brand, Loading, Modal, MonthPicker, Retry, today } from './ui'
import { Profile } from './Access'
import { History } from './History'
import { Overview, Reports } from './Overview'
import { Accounts, Categories, Budgets, Recurrences, Dialog } from './manage'
import { appUrl, historyUrl, period, go } from './navigation'
import type { ManageProps, Editor } from './model'
import { initialsFor, MotionControl, type Settings } from './motion'
import { useResource } from './useResource'

const pages = {
  inicio: ['Visão geral', House],
  movimentacoes: ['Movimentações', ArrowLeftRight],
  contas: ['Contas', CreditCard],
  categorias: ['Categorias', Tag],
  orcamentos: ['Orçamentos', ChartNoAxesColumnIncreasing],
  recorrencias: ['Recorrências', RefreshCw],
  relatorios: ['Relatórios', FileText],
  perfil: ['Meu perfil', UserRound],
} as const
interface Props {
  user: User
  onUser: (user: User | null) => void
  settings: Settings
  url: URL
}

function Detail({ id, manage }: { id: string; manage: ManageProps }) {
  const load = useCallback(() => api<Entry>('/transactions/' + encodeURIComponent(id)), [id])
  const { data, error, retry } = useResource(load, id)
  if (data) return <Dialog {...manage} editor={{ kind: 'transaction', item: data }} />
  return (
    <Modal title="Movimentação" onClose={manage.close}>
      {error ? <Retry message={error} retry={retry} /> : <Loading />}
    </Modal>
  )
}
export function Workspace({ user, onUser, settings, url }: Props) {
  const [, , slug, detail] = url.pathname.split('/')
  const view = Object.hasOwn(pages, slug) ? (slug as keyof typeof pages) : 'inicio'
  const id = view === 'movimentacoes' ? detail : undefined
  const [title] = pages[view]
  const day = user.demo ? '2026-12-15' : today()
  const current = day.slice(0, 7)
  const raw = url.searchParams.get('mes') || ''
  const month = /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(raw) ? raw : current
  const accountId = view === 'relatorios' ? url.searchParams.get('accountId') || undefined : undefined
  const [menu, setMenu] = useState(false)
  const [chosen, setChosen] = useState<Entry>()
  useEffect(() => {
    if (!id) setChosen(undefined)
  }, [id])
  const [editor, setEditor] = useState<Editor | null>(null)
  const [revision, refresh] = useState(0)
  const [toast, notify] = useState('')
  const [confirmed, setConfirmed] = useState<string>()
  const { prefs, save, motion } = settings
  const { hidden } = prefs
  const toggle = () => save({ hidden: !hidden })
  useEffect(() => {
    document.title = title + ' · FinTrack'
    const dismiss = () => {
      setMenu(false)
      setEditor(null)
    }
    window.addEventListener('popstate', dismiss)
    return () => window.removeEventListener('popstate', dismiss)
  }, [title])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => {
      notify('')
      setConfirmed(undefined)
    }, 3200)
    return () => clearTimeout(timer)
  }, [toast, revision])
  const load = useCallback(async () => {
    const [accounts, categories, budgets, recurrences, summary] = await Promise.all([
      api<Account[]>('/accounts?month=' + month),
      api<Category[]>('/categories'),
      api<Budget[]>('/budgets?month=' + month),
      api<Recurrence[]>('/recurrences'),
      api<Summary>(
        '/summary?month=' + month + (accountId ? '&accountId=' + encodeURIComponent(accountId) : ''),
      ),
    ])
    return { accounts, categories, budgets, recurrences, summary }
  }, [month, accountId])
  const { data, error, retry } = useResource(load, [month, accountId, revision].join(':'))
  function changeMonth(m: string) {
    const params = new URLSearchParams(url.search)
    params.set('mes', m)
    for (const key of ['from', 'to', 'livre', 'pagina']) params.delete(key)
    go(url.pathname + '?' + params)
  }
  const inspect = (filter: Filter) => {
    const selected = filter.from?.slice(0, 7) || month
    go(historyUrl(selected, { ...period(selected), ...filter }))
  }
  function closeDetail() {
    if (history.state?.detail) history.back()
    else go('/app/movimentacoes' + url.search, { replace: true })
  }
  const manage: ManageProps = {
    accounts: data?.accounts || [],
    categories: data?.categories || [],
    budgets: data?.budgets || [],
    recurrences: data?.recurrences || [],
    editor,
    month,
    day,
    hidden,
    inspect,
    selectedAccount: accountId,
    confirmedId: confirmed,
    open(next) {
      if (next.kind === 'transaction' && next.item) {
        setChosen(next.item)
        go('/app/movimentacoes/' + next.item.id + (view === 'movimentacoes' ? url.search : '?mes=' + month), {
          detail: true,
        })
      } else setEditor(next)
    },
    openHistory: (accountId) => inspect({ accountId }),
    close: () => {
      if (id) closeDetail()
      else setEditor(null)
    },
    saved(message, m) {
      if (editor?.kind === 'recurrence' && editor.action === 'confirm') setConfirmed(editor.item?.id)
      setEditor(null)
      if (id) closeDetail()
      else if (m && m !== month) changeMonth(m)
      refresh((n) => n + 1)
      notify(message)
    },
  }
  const nav = (
    <>
      <a className="home" href={appUrl('inicio', month)} aria-label="FinTrack" onClick={() => setMenu(false)}>
        <Brand />
      </a>
      <nav aria-label="Principal">
        {Object.entries(pages).map(([key, [name, Icon]]) => (
          <a
            key={key}
            href={appUrl(key, month)}
            data-focus-key={'nav-' + key}
            aria-current={view === key ? 'page' : undefined}
            onClick={() => setMenu(false)}
          >
            <Icon />
            <span className="nav-mask">
              <span>{name}</span>
              <span aria-hidden="true" data-copy={name} />
            </span>
            {view === key && <ArrowRight className="selected-arrow" />}
          </a>
        ))}
      </nav>
      <MotionControl settings={settings} />
      <a
        href={appUrl('perfil', month)}
        data-focus-key="profile"
        className="profile-link"
        onClick={() => setMenu(false)}
      >
        <span className="sr">Dados do perfil</span>
        <span className="avatar">{initialsFor(user, prefs)}</span>
        <span>
          <b>{user.name}</b>
          <small>{user.demo ? 'Demo' : 'Perfil pessoal'}</small>
        </span>
      </a>
    </>
  )
  function content() {
    if (view === 'perfil')
      return (
        <Profile
          user={user}
          done={onUser}
          settings={settings}
          restored={(profile) => {
            onUser(profile)
            settings.reset()
            refresh((n) => n + 1)
            go('/app?mes=2026-12')
            notify('Demonstração restaurada.')
          }}
        />
      )
    if (error) return <Retry message={error} retry={retry} />
    if (!data) return <Loading />
    const summary = data.summary
    switch (view) {
      case 'movimentacoes':
        return <History manage={manage} url={url} balance={summary.balance} toggle={toggle} />
      case 'contas':
        return <Accounts {...manage} />
      case 'categorias':
        return <Categories {...manage} />
      case 'orcamentos':
        return <Budgets {...manage} />
      case 'recorrencias':
        return <Recurrences {...manage} />
      case 'relatorios':
        return <Reports summary={summary} manage={manage} />
      default:
        return <Overview summary={summary} manage={manage} toggle={toggle} />
    }
  }
  return (
    <div className="workspace" data-view={view} data-motion={motion ? 'on' : 'off'}>
      <a
        href="#conteudo"
        className="skip"
        onClick={(e) => {
          e.preventDefault()
          document.querySelector('main')?.focus()
        }}
      >
        Ir para o conteúdo
      </a>
      <aside className="sidebar">{nav}</aside>
      <div className="mobile-bar">
        <a href={appUrl('inicio', month)}>
          <Brand />
        </a>
        <button className="icon-btn" aria-label="Abrir menu" onClick={() => setMenu(true)}>
          <Menu />
        </button>
      </div>
      {menu && (
        <Modal title="Menu" onClose={() => setMenu(false)}>
          <div className="mobile-nav">{nav}</div>
        </Modal>
      )}
      <main id="conteudo" tabIndex={-1}>
        <header className="page-head">
          <h1 key={view}>
            {view === 'inicio' ? (
              <>
                Visão <em>geral</em>
              </>
            ) : (
              title
            )}
          </h1>
          <div className="page-actions">
            <MonthPicker month={month} current={current} onChange={changeMonth} />
            <button
              className="btn primary quick"
              data-focus-key="quick"
              disabled={!data}
              aria-label="Nova movimentação"
              onClick={() =>
                manage.open({
                  kind: 'transaction',
                  accountId:
                    view === 'movimentacoes' ? url.searchParams.get('accountId') || undefined : accountId,
                })
              }
            >
              <Plus /> <span>Nova movimentação</span>
            </button>
          </div>
        </header>
        {content()}
      </main>
      {id && data ? (
        chosen?.id === id ? (
          <Dialog {...manage} editor={{ kind: 'transaction', item: chosen }} />
        ) : (
          <Detail id={id} manage={manage} />
        )
      ) : (
        <Dialog {...manage} />
      )}
      {toast && (
        <div className="toast" role="status">
          <CheckCircle2 />
          {toast}
          <button className="icon-btn" onClick={() => notify('')} aria-label="Dispensar mensagem">
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
