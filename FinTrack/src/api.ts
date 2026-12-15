import type { ApiError } from '../shared/types'

export class ApiException extends Error {
  fields: Record<string, string>
  constructor(
    error: ApiError,
    readonly status = 0,
  ) {
    super(error.message)
    this.fields = error.fields ?? {}
  }
}

export async function request(path: string, method = 'GET', body?: unknown) {
  const response = __PAGES__
    ? await (await import('./pagesDemo')).demoRequest(path, method, body)
    : await fetch('/api' + path, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => {
        throw new ApiException({ message: 'Sem conexão com o servidor. Tente novamente.' })
      })
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('session-ended'))
    }
    const fallback = { message: 'Não foi possível concluir a operação. Tente novamente.' }
    const error = await response.json().catch(() => fallback)
    throw new ApiException(error?.message ? error : fallback, response.status)
  }
  return response
}

export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await request(path, method, body)
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}
