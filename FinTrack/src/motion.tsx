import { useEffect, useState } from 'react'
import type { User } from '../shared/types'

export interface Preferences {
  initials: string
  paused: boolean
  hidden: boolean
}
const defaults: Preferences = { initials: '', paused: false, hidden: false }
export function initialsFor(user: User, prefs: Preferences) {
  return (
    prefs.initials ||
    user.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase()
  )
}
function readPrefs(key: string): Preferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}')
    return {
      initials: typeof value?.initials === 'string' ? value.initials.slice(0, 3) : '',
      paused: value?.paused === true,
      hidden: value?.hidden === true,
    }
  } catch {
    return defaults
  }
}
// A escolha de movimento vale desde a capa, antes de conhecermos o perfil.
// A ausência da chave preserva as pausas salvas nas versões anteriores.
const motionKey = 'fintrack.motion'
function readMotion() {
  try {
    const value = localStorage.getItem(motionKey)
    if (value === 'on' || value === 'off' || value === 'auto') return value
  } catch {
    // O navegador pode bloquear armazenamento local.
  }
}

export function useSettings(id?: string) {
  const key = 'fintrack.preferences.' + (id || 'visitor')
  const [memory, remember] = useState<Record<string, Preferences>>({})
  const prefs = memory[key] || readPrefs(key)
  const [choice, choose] = useState(readMotion)
  const [system, setSystem] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mode = choice ?? (prefs.paused ? 'off' : 'auto')
  // O link da apresentação vale só nesta visita. Uma pausa salva tem prioridade.
  const presentation = __PAGES__ && new URLSearchParams(location.search).get('efeitos') === '3d'
  const motion = mode === 'auto' ? !system || presentation : mode === 'on'
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)')
    const listener = () => setSystem(m.matches)
    m.addEventListener('change', listener)
    return () => m.removeEventListener('change', listener)
  }, [])
  function save(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch }
    remember((state) => ({ ...state, [key]: next }))
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Nesta aba, a memória mantém as preferências. */
    }
  }
  function setMotion(enabled: boolean) {
    const next = !enabled ? 'off' : system ? 'on' : 'auto'
    choose(next)
    try {
      localStorage.setItem(motionKey, next)
    } catch {
      // A escolha ainda acompanha a navegação nesta aba.
    }
  }
  return { prefs, save, motion, setMotion, system, reset: () => save(defaults) }
}
export type Settings = ReturnType<typeof useSettings>
