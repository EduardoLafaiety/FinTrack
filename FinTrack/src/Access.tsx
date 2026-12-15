import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Eye, EyeOff, LogOut } from 'lucide-react'
import type { User } from '../shared/types'
import { api, ApiException } from './api'
import { Brand, Modal } from './ui'
import { go, routeHref } from './navigation'
import { initialsFor, type Settings } from './motion'
import { Contours } from './Art'
import { RgbStroke } from './scene/RgbStroke'

export function Demo({ done, label = 'Entrar' }: { done: (user: User) => void; label?: string }) {
  const [pending, setPending] = useState(false)
  const [error, showError] = useState('')
  async function launch() {
    setPending(true)
    showError('')
    try {
      done(await api<User>('/auth/demo', 'POST'))
    } catch (e) {
      showError(
        e instanceof ApiException ? e.message : 'Não foi possível abrir a demonstração. Tente novamente.',
      )
      setPending(false)
    }
  }
  return (
    <div className="demo-entry">
      <button type="button" className="btn demo" onClick={launch} disabled={pending}>
        {pending ? 'Abrindo…' : label}
        <ArrowUpRight />
      </button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  )
}

function Credentials({
  mode,
  user,
  done,
}: {
  mode: 'login' | 'register' | 'profile' | 'password'
  user?: User
  done: (user: User) => void
}) {
  const [failure, setFailure] = useState<ApiException>()
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [success, setSuccess] = useState('')
  const editing = mode === 'profile' || mode === 'password'
  const submit = async (body: object) => {
    setBusy(true)
    setFailure(undefined)
    setSuccess('')
    try {
      const profile = await api<User>(editing ? '/' + mode : '/auth/' + mode, editing ? 'PUT' : 'POST', body)
      done(profile)
      setSuccess(mode === 'profile' ? 'Perfil atualizado.' : 'Senha alterada.')
      setVisible(false)
      return true
    } catch (error) {
      setFailure(error as ApiException)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            '.access-body [aria-invalid=true], .profile-grid [aria-invalid=true], .form [role=alert]',
          )
          ?.focus(),
      )
    } finally {
      setBusy(false)
    }
  }
  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const saved = await submit(Object.fromEntries(new FormData(form)))
    if (saved && mode === 'password') form.reset()
  }
  function field(name: string, label: string, autocomplete: string, initial?: string) {
    const secret = autocomplete.includes('password')
    const failureText = failure?.fields[name]
    return (
      <div className="field">
        <label htmlFor={name}>{label}</label>
        <div className="input-group">
          <input
            required
            name={name}
            id={name}
            autoComplete={autocomplete}
            readOnly={!!user?.demo && name === 'email'}
            defaultValue={initial}
            aria-invalid={!!failureText}
            aria-describedby={failureText ? name + '-help' : undefined}
            type={secret && !visible ? 'password' : name === 'email' ? 'email' : 'text'}
            minLength={secret ? 8 : 1}
            maxLength={secret ? 128 : name === 'name' ? 60 : 254}
            placeholder={
              secret ? 'Mínimo de 8 caracteres' : name === 'email' ? 'voce@exemplo.com' : 'Seu nome'
            }
          />
          {secret && name !== 'currentPassword' && (
            <button
              className="icon-btn"
              type="button"
              aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          )}
        </div>
        {failureText && (
          <span className="field-error" id={name + '-help'}>
            {failureText}
          </span>
        )}
      </div>
    )
  }
  return (
    <form className="form" onSubmit={onSubmit} onChange={() => setSuccess('')}>
      {(mode === 'profile' || mode === 'register') && field('name', 'Nome', 'name', user?.name)}
      {mode !== 'password' && field('email', 'E-mail', 'email', user?.email)}
      {mode === 'password' && field('currentPassword', 'Senha atual', 'current-password')}
      {mode === 'password'
        ? field('newPassword', 'Nova senha', 'new-password')
        : mode !== 'profile' &&
          field('password', 'Senha', mode === 'login' ? 'current-password' : 'new-password')}
      {failure && (
        <div className="error" tabIndex={-1} role="alert">
          {failure.message}
        </div>
      )}
      {success && mode === 'password' && (
        <div role="status" className="positive">
          {success}
        </div>
      )}
      <button type="submit" className="btn primary" disabled={busy}>
        {busy
          ? 'Aguarde…'
          : { login: 'Entrar', register: 'Criar conta', profile: 'Salvar perfil', password: 'Alterar senha' }[
              mode
            ]}
        {!editing && <ArrowRight size={18} />}
      </button>
    </form>
  )
}

export function Access({ done, create }: { done: (user: User) => void; create: boolean }) {
  const mode = create ? 'register' : 'login'
  return (
    <main className="access" tabIndex={-1}>
      <div className="access-art">
        <a href={routeHref('/')} className="home">
          <Brand />
        </a>
        <div className="access-object" data-studio="">
          <Contours />
        </div>
        <p>
          Seu dinheiro,
          <br />
          <em>
            sob controle.
            <svg aria-hidden="true" viewBox="0 0 320 30" fill="none">
              <RgbStroke period={320} tips={[[83, 17, 16], [311, 5, 32]]}>
                <path pathLength="1" d="M83 17 C18 34 1 16 103 10 C182 5 234 23 311 5" />
              </RgbStroke>
            </svg>
          </em>
        </p>
      </div>
      <section className="access-body">
        <a className="link" href={routeHref('/')}>
          <ArrowLeft /> Voltar ao início
        </a>
        {__PAGES__ ? (
          <>
            <h1>Explore a <em>demo.</em></h1>
            <p>Abra o painel de Ana Lima e experimente registrar uma despesa. Veja o saldo, o gráfico e o orçamento mudarem juntos.</p>
            <p>Use apenas dados fictícios. Os lançamentos ficam nesta aba e podem ser restaurados em Meu perfil. Você não precisa de senha.</p>
          </>
        ) : (
          <>
            <h1>{create ? 'Criar conta' : 'Entrar'}</h1>
            <Credentials mode={mode} done={done} />
            <p>
              {create ? 'Já tem uma conta?' : 'Ainda não tem conta?'}{' '}
              <a className="link" href={routeHref(create ? '/entrar' : '/cadastro')}>
                {create ? 'Entrar' : 'Cadastre-se'}
              </a>
            </p>
          </>
        )}
        <Demo done={done} label={__PAGES__ ? 'Entrar' : 'Explorar demo'} />
      </section>
    </main>
  )
}

export function Profile({
  user,
  done,
  settings,
  restored,
}: {
  user: User
  done: (user: User | null) => void
  settings: Settings
  restored: (profile: User) => void
}) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, notify] = useState('')
  const [initials, setInitials] = useState(settings.prefs.initials)
  const [paused, pause] = useState<boolean>()
  const [hidden, hide] = useState(settings.prefs.hidden)
  async function action(reset: boolean) {
    setBusy(true)
    setError('')
    try {
      if (reset) {
        const profile = await api<User>('/auth/demo/reset', 'POST')
        setConfirm(false)
        restored(profile)
      } else {
        await api('/auth/logout', 'POST')
        done(null)
        go(__PAGES__ ? '/' : '/entrar', { replace: true })
      }
    } catch (e) {
      setError(e instanceof ApiException ? e.message : 'Não foi possível concluir a ação.')
      setBusy(false)
    }
  }
  return (
    <>
      <div className="profile-grid">
        <section>
          <div className="profile-title">
            <span className="avatar">{initialsFor(user, { ...settings.prefs, initials })}</span>
            <h2>{__PAGES__ ? 'Perfil de demonstração' : 'Dados pessoais'}</h2>
          </div>
          <Credentials
            key={user.name + user.email}
            mode="profile"
            user={user}
            done={(u) => {
              done(u)
              notify('Perfil atualizado.')
            }}
          />
          {message && (
            <p role="status" className="feedback">
              {message}
            </p>
          )}
        </section>
        <section>
          <h2>Preferências</h2>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              settings.save({ initials, hidden })
              if (paused !== undefined) settings.setMotion(!paused)
              pause(undefined)
              notify('Preferências salvas neste navegador.')
            }}
          >
            <label className="field">
              Iniciais
              <input
                value={initials}
                onChange={(e) => setInitials(e.target.value.toLocaleUpperCase('pt-BR').slice(0, 3))}
                placeholder="Automáticas"
                maxLength={3}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={paused ?? !settings.motion}
                onChange={(e) => pause(e.target.checked)}
                aria-describedby={settings.system ? 'motion-help' : undefined}
              />
              Reduzir movimento
            </label>
            {settings.system && (
              <p id="motion-help">Seu sistema reduz o movimento. Desmarque para ativar os efeitos só no FinTrack.</p>
            )}
            <label className="check">
              <input type="checkbox" checked={hidden} onChange={(e) => hide(e.target.checked)} />
              Ocultar valores
            </label>
            <button className="btn primary">Salvar preferências</button>
          </form>
        </section>
        {!user.demo && (
          <section>
            <h2>Segurança</h2>
            <Credentials mode="password" user={user} done={done} />
          </section>
        )}
        <section className="profile-actions">
          <h2>{user.demo ? 'Demonstração' : 'Sessão'}</h2>
          {user.demo && (
            <>
              {__PAGES__ && <p>Use apenas dados fictícios. Os lançamentos ficam nesta aba do navegador.</p>}
              <p>Restaure os lançamentos originais de dezembro de 2026 neste espaço de demonstração.</p>
              <button
                className="btn"
                onClick={() => {
                  setError('')
                  setConfirm(true)
                }}
              >
                Restaurar demonstração
              </button>
            </>
          )}
          <button className="btn" onClick={() => void action(false)} disabled={busy}>
            <LogOut />
            Sair
          </button>
          {!confirm && error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </section>
      </div>
      {confirm && (
        <Modal title="Restaurar demonstração?" onClose={() => !busy && setConfirm(false)}>
          <p>
            Os lançamentos e ajustes feitos neste espaço serão substituídos pelos dados iniciais de Ana Lima.
          </p>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <button type="button" className="btn" disabled={busy} onClick={() => setConfirm(false)}>
              Cancelar
            </button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void action(true)}>
              Restaurar
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
