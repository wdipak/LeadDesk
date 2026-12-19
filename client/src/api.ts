export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfter = 0,
  ) {
    super(message)
  }
}
export async function api<T>(path: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch('/api' + path, {
    method,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000),
    headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw new ApiError(
      res.status,
      data?.error || 'Could not reach LeadDesk. Please try again.',
      Number(res.headers.get('Retry-After')),
    )
  return data
}
export function problem(error: unknown) {
  return error instanceof ApiError ? error.message : 'Check your connection and try again.'
}
