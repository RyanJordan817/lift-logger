export type FetchImplementation = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>

interface LiftLoggerApiOptions {
  baseUrl: string
  getToken: () => Promise<string | null>
  fetchImpl?: FetchImplementation
}

export function createLiftLoggerApi({
  baseUrl,
  getToken,
  fetchImpl = fetch,
}: LiftLoggerApiOptions) {
  const apiFetch = async (path: string, init: RequestInit = {}) => {
    const token = await getToken()
    const headers = new Headers(init.headers)
    if (token) headers.set('Authorization', `Bearer ${token}`)

    return fetchImpl(`${baseUrl}${path}`, { ...init, headers })
  }

  return async function request<T>(
    path: string,
    init?: RequestInit
  ): Promise<T> {
    const response = await apiFetch(path, init)
    const data: unknown = await response.json().catch(() => null)

    if (!response.ok) {
      const message =
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
          ? data.error
          : `Request failed with status ${String(response.status)}`
      throw new Error(message)
    }

    return data as T
  }
}
