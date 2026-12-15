import { useState, useLayoutEffect } from 'react'
import { flushSync } from 'react-dom'
import type { Filter } from '../shared/types'

// No Pages o caminho do documento é o do repositório. Reservamos "#/" para
// rotas e deixamos as âncoras da apresentação (#recursos, #duvidas…) nativas.
export function routeHref(path: string) {
  return __PAGES__ ? '#' + path : path
}
function internalPath(href: string) {
  const path = __PAGES__ && href.startsWith('#/') ? href.slice(1) : href
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') ? path : null
}
function current() {
  return __PAGES__ ? internalPath(location.hash) ?? '/' : location.pathname + location.search
}
export function currentPathname() {
  return new URL(current(), location.origin).pathname
}

export function appUrl(
  view: string,
  month: string,
  params: Record<string, string | number | undefined> = {},
) {
  const query = new URLSearchParams({ mes: month })
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value))
  return routeHref('/app' + (view === 'inicio' ? '' : '/' + view) + '?' + query)
}
export function period(month: string) {
  const [y, m] = month.split('-').map(Number)
  return { from: month + '-01', to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) }
}
export function historyUrl(month: string, filter: Filter = {}, page = 1) {
  return appUrl('movimentacoes', month, {
    ...filter,
    livre: filter.from && filter.to ? undefined : '1',
    pagina: page > 1 ? page : undefined,
  })
}
export function readFilter(month: string, q: URLSearchParams): Filter {
  const f: Filter = q.has('livre') ? {} : period(month)
  for (const key of ['from', 'to', 'search', 'categoryId', 'accountId'] as const) {
    const value = q.get(key)
    if (value) f[key] = value
  }
  const kind = q.get('type')
  if (kind === 'INCOME' || kind === 'EXPENSE' || kind === 'TRANSFER') f.type = kind
  return f
}

interface Options {
  replace?: boolean
  instant?: boolean
  detail?: boolean
}
export function go(url: string, opts: Options = {}) {
  const path = internalPath(url)
  if (!path) return
  const target = routeHref(path)
  if (opts.replace) history.replaceState(history.state, '', target)
  else {
    const active = document.activeElement?.closest<HTMLElement>('[data-focus-key]')
    history.replaceState({ ...history.state, y: window.scrollY, focusKey: active?.dataset.focusKey }, '')
    history.pushState({ detail: opts.detail }, '', target)
  }
  window.dispatchEvent(new CustomEvent('fin-navigate', { detail: opts }))
}

export function useRoute() {
  const [route, setRoute] = useState(current)
  useLayoutEffect(() => {
    history.scrollRestoration = 'manual'
    let transition: ViewTransition | undefined
    let stop: (() => void) | undefined
    function change(event: Event) {
      const opts: Options = event instanceof CustomEvent ? event.detail : {}
      const from = document.documentElement.dataset.route || '/'
      const next = current()
      const { pathname: to, search } = new URL(next, location.origin)
      const pop = event.type === 'popstate'
      const state = history.state
      const entry = /^\/app\/movimentacoes\/[^/]+$/
      const detail = entry.test(to) || entry.test(from)
      let returning: HTMLElement | null = null
      const update = () => {
        if (next !== current()) return
        document.querySelector('[data-opening]')?.removeAttribute('data-opening')
        flushSync(() => setRoute(next))
        document.documentElement.dataset.route = to
        if (opts.instant) return
        if (!detail || pop) window.scrollTo(0, pop ? state?.y || 0 : 0)
        const focus = () => {
          const key = pop && state?.focusKey
          const target = key
            ? document.querySelector<HTMLElement>('[data-focus-key="' + CSS.escape(key) + '"]')
            : null
          if (key && !target && document.querySelector('.loading')) return false
          if (pop) window.scrollTo(0, state?.y || 0)
          if (
            typeof document.startViewTransition === 'function' &&
            detail &&
            target?.classList.contains('entry-row') &&
            document.documentElement.dataset.motion === 'on'
          ) {
            returning = target
            target.dataset.opening = 'true'
          }
          if (!entry.test(to))
            (target || document.querySelector<HTMLElement>('main'))?.focus({ preventScroll: true })
          return true
        }
        if (!focus()) {
          const observer = new MutationObserver(() => {
            if (focus()) observer.disconnect()
          })
          observer.observe(document.body, { childList: true, subtree: true })
          const timer = setTimeout(() => observer.disconnect(), 4000)
          stop = () => {
            observer.disconnect()
            clearTimeout(timer)
          }
        }
      }
      stop?.()
      transition?.skipTransition()
      if (opts.instant || from === to) {
        setRoute(next)
        document.documentElement.dataset.route = to
        return
      }
      const root = document.documentElement
      root.toggleAttribute('data-return', pop)
      const internal = from.startsWith('/app') && to.startsWith('/app')
      const hasBalance = (path: string) => path === '/app' || path === '/app/movimentacoes'
      root.toggleAttribute('data-shared-balance', hasBalance(from) && hasBalance(to))
      root.toggleAttribute(
        'data-catalog-cut',
        to === '/app/movimentacoes' &&
          /\/(contas|categorias|orcamentos)$/.test(from) &&
          /[?&](?:categoryId|accountId)=/.test(search),
      )
      root.dataset.cut = detail
        ? 'detail'
        : internal
          ? 'section'
          : to.startsWith('/app')
            ? 'enter'
            : to === '/'
              ? 'home'
              : 'access'
      if (!document.startViewTransition || root.dataset.motion !== 'on') {
        update()
        return
      }
      const active = document.activeElement
      if (active instanceof HTMLElement && entry.test(to)) active.dataset.opening = 'true'
      transition = document.startViewTransition(update)
      // O navegador pode cancelar a animação quando a janela ou o zoom mudar.
      void transition.ready.catch(() => {})
      void transition.finished.finally(() => {
        if (active instanceof HTMLElement) delete active.dataset.opening
        if (returning) delete returning.dataset.opening
      })
    }
    function click(event: MouseEvent) {
      const a = event.target instanceof Element ? event.target.closest('a') : null
      const path = internalPath(a?.getAttribute('href') ?? '')
      if (
        !a ||
        !path ||
        a.target ||
        a.origin !== location.origin ||
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return
      event.preventDefault()
      if (current() !== path) go(path)
    }
    document.documentElement.dataset.route = currentPathname()
    document.addEventListener('click', click)
    window.addEventListener('fin-navigate', change)
    window.addEventListener('popstate', change)
    return () => {
      stop?.()
      document.removeEventListener('click', click)
      window.removeEventListener('fin-navigate', change)
      window.removeEventListener('popstate', change)
    }
  }, [])
  return new URL(route, location.origin)
}
