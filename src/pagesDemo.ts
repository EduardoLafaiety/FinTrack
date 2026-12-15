import { z } from 'zod'
import { edit } from './pagesDemo/edit'
import { query } from './pagesDemo/queries'
import { fail, initialState, loadState, saveState } from './pagesDemo/state'

// Variante estática da demonstração. Nenhuma solicitação de dados sai da aba.
export async function demoRequest(path: string, method = 'GET', body?: unknown): Promise<Response> {
  try {
    const url = new URL(path, 'https://fintrack.invalid')
    const state = loadState()
    if (method === 'POST' && url.pathname === '/auth/demo') {
      const demo = state ?? initialState()
      demo.active = true
      saveState(demo)
      return Response.json(demo.user)
    }
    if (method === 'POST' && url.pathname === '/auth/logout') {
      if (state) saveState({ ...state, active: false })
      return Response.json({ ok: true })
    }
    if (!state?.active) fail('Abra a demonstração para continuar.', undefined, 401)
    if (method === 'POST' && url.pathname === '/auth/demo/reset') {
      const demo = initialState()
      saveState(demo)
      return Response.json(demo.user)
    }
    if (method === 'GET') return query(state, url)
    const result = edit(state, url.pathname, method, body)
    saveState(state)
    return Response.json(result)
  } catch (error) {
    if (error instanceof Response) return error
    if (error instanceof z.ZodError) {
      const fields: Record<string, string> = {}
      for (const issue of error.issues) {
        const field = issue.path[0]
        if (typeof field === 'string') fields[field] ??= 'Confira o valor informado.'
      }
      return Response.json({ message: 'Confira os dados informados.', fields }, { status: 400 })
    }
    return Response.json({ message: 'Não foi possível concluir a operação na demonstração.' }, { status: 400 })
  }
}
