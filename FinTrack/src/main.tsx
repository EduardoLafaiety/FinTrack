import '@fontsource-variable/mona-sans/standard.css'
import '@fontsource/bodoni-moda/latin-400-italic.css'
import '@fontsource/anton/latin-400.css'
import './style.css'
import './workspace.css'
import './dashboard.css'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useLayoutEffect, Suspense, lazy } from 'react'
import type { User } from '../shared/types'
import { api, ApiException } from './api'
import { Landing } from './Landing'
import { Access } from './Access'
import { Workspace } from './Workspace'
import { Loading, Retry } from './ui'
import { useResource } from './useResource'
import { currentPathname, go, routeHref, useRoute } from './navigation'
import { ResumeMotion, useSettings } from './motion'
import { animateFavicon } from './scene/brand'
import { setSpectrumMotion } from './scene/spectrum'

const Studio = lazy(() => import('./scene/Studio').then((module) => ({ default: module.Studio })))
async function restore() {
  try {
    return await api<User>('/auth/me')
  } catch (e) {
    if (e instanceof ApiException && e.status === 401) return null
    throw e
  }
}
function restoreDemo() {
  return api<User>('/auth/demo', 'POST')
}
function App() {
  const url = useRoute()
  const privatePage = /^\/app(\/|$)/.test(url.pathname)
  const [session, setSession] = useState<User | null>()
  // Um link compartilhado deve abrir com os dados fictícios da própria aba.
  const startDemo = __PAGES__ && privatePage && session === undefined
  const { data, error, retry } = useResource(startDemo ? restoreDemo : restore, startDemo ? 'demo' : 'session')
  const user = session === undefined ? data : session
  const [explore, setExplore] = useState(false)
  const landing = url.pathname === '/'
  const settings = useSettings(privatePage ? user?.id : undefined)
  const { motion } = settings
  const toggleExplore = () => setExplore(!explore)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.motion = motion ? 'on' : 'off'
    setSpectrumMotion(motion)
    root.dataset.appearance = landing ? 'paper' : 'graphite'
    const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    if (theme) theme.content = getComputedStyle(root).getPropertyValue(landing ? '--paper' : '--dark').trim()
  }, [motion, landing])
  useEffect(() => {
    if (motion) return animateFavicon()
  }, [motion])
  useEffect(() => {
    const expired = () => {
      setSession(null)
      go('/entrar', { replace: true })
    }
    window.addEventListener('session-ended', expired)
    return () => window.removeEventListener('session-ended', expired)
  }, [])
  useEffect(() => {
    if (privatePage && user === null && currentPathname() === url.pathname)
      go('/entrar?voltar=' + encodeURIComponent(url.pathname + url.search), { replace: true, instant: true })
  }, [privatePage, user, url.pathname, url.search])

  function login(profile: User) {
    const next = url.searchParams.get('voltar')
    setSession(profile)
    setExplore(false)
    go(!profile.demo && next && /^\/app([/?]|$)/.test(next) ? next : '/app', { replace: !landing })
  }
  const mode = landing
    ? 'landing'
    : !privatePage
      ? 'access'
      : !user
        ? 'none'
        : url.pathname === '/app'
          ? 'dashboard'
          : url.pathname.startsWith('/app/movimentacoes')
            ? 'history'
            : 'none'
  return (
    <ResumeMotion value={motion ? undefined : () => settings.setMotion(true)}>
      <Suspense fallback={null}>
        <Studio mode={mode} motion={motion} explore={landing && explore} />
      </Suspense>
      {landing ? (
        <Landing
          user={user}
          done={login}
          explore={explore}
          toggleExplore={toggleExplore}
          settings={settings}
        />
      ) : !privatePage ? (
        <Access key={url.pathname} create={url.pathname === '/cadastro'} done={login} />
      ) : user ? (
        <Workspace key={user.id} user={user} onUser={setSession} url={url} settings={settings} />
      ) : error ? (
        <Retry message={error} retry={retry} />
      ) : (
        <Loading />
      )}
    </ResumeMotion>
  )
}

if (
  currentPathname() === '/' &&
  /^#(inicio|movimentacoes|contas|categorias|orcamentos|recorrencias|relatorios|perfil)$/.test(location.hash)
) {
  const path = location.hash === '#inicio' ? '/app' : '/app/' + location.hash.slice(1)
  history.replaceState(null, '', routeHref(path))
}
createRoot(document.getElementById('root')!).render(<App />)
