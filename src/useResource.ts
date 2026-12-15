import { useEffect, useState } from 'react'

// Ignora respostas atrasadas de um período ou de um filtro anterior.
export function useResource<T>(load: () => Promise<T>, key: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>()
  const requestKey = key + '#' + attempt
  useEffect(() => {
    let active = true
    load().then(
      (data) => {
        if (active) setResult({ key: requestKey, data })
      },
      (error) => {
        if (active) setResult({ key: requestKey, error: error.message })
      },
    )
    return () => {
      active = false
    }
  }, [load, requestKey])
  return {
    ...(result?.key === requestKey ? result : {}),
    retry: () => setAttempt((value) => value + 1),
  }
}
