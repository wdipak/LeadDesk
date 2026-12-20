export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export function get<T>(path: string, signal: AbortSignal) {
  return api<T>(path, 'GET', undefined, signal)
}

export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(20_000)
  const res = await fetch('/api' + path, {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw new ApiError(res.status, data?.error || 'Could not reach LeadDesk. Please try again.')
  return data
}
export function problem(error: unknown) {
  return error instanceof ApiError ? error.message : 'Check your connection and try again.'
}
