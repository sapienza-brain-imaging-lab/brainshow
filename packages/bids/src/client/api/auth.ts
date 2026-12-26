import type { AuthStatus } from '../../shared'

/** Why the last login did not succeed */
export type LoginError = 'expired' | 'failed'

export interface AuthClient {
  /** Who is the user, and what can be done */
  status(signal?: AbortSignal): Promise<AuthStatus>
  /** Address that starts the login: the browser must visit it */
  loginUrl: string
  /** Leaves the page to log in: the server then goes back to the home */
  login(): void
  /** Without leaving the page. The error tells why it failed */
  loginWithPassword(user: string, password: string): Promise<void>
  logout(): Promise<void>
  /**
   * Sends this "Authorization" header with all the next requests, for the plugins of the
   * server that need it. It is only kept in memory: status() tells whether it is
   * valid, or forgets it.
   */
  setAuthorization(value: string | undefined): void
  /** Reads the outcome of the last login from the address of the page */
  getLoginError(search?: string): LoginError | undefined
}

const loginErrors: readonly string[] = [
  'expired',
  'failed'
] satisfies LoginError[]

export function createAuthClient(
  serverUrl: string,
  headers: Record<string, string>
): AuthClient {
  const url = `${serverUrl}/auth`

  async function request(path: string, init?: RequestInit) {
    const response = await fetch(`${url}/${path}`, { ...init, headers })
    const { ok, status } = response
    if (!ok) throw new Error(describeStatus(status))
    return response
  }

  return {
    status: async (signal) => {
      const { authorization } = headers
      const status: AuthStatus = await (
        await request('status', { signal })
      ).json()
      // With a wrong one, not even public data could be read
      if (status.isRefused && headers.authorization === authorization)
        delete headers.authorization
      return status
    },
    loginUrl: `${url}/login`,
    login: () => window.location.assign(`${url}/login`),
    loginWithPassword: async (user, password) => {
      const response = await fetch(`${url}/login`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ user, password })
      })
      if (response.ok) return
      const { message } = await response.json().catch(() => ({}))
      throw new Error(message ?? describeStatus(response.status))
    },
    logout: async () => {
      await request('logout', { method: 'POST' })
    },
    setAuthorization: (value) => {
      if (value) headers.authorization = value
      else delete headers.authorization
    },
    getLoginError: (search = window.location.search) => {
      const error = new URLSearchParams(search).get('login')
      return error !== null && loginErrors.includes(error)
        ? (error as LoginError)
        : undefined
    }
  }
}

const describeStatus = (status: number) =>
  // These come from a proxy, when the server behind it does not answer
  [502, 503, 504].includes(status)
    ? `The server cannot be reached (status ${status})`
    : `The server returned an error (status ${status})`

/** Whether a request failed because the user has to log in */
export const isUnauthorized = (error: unknown) =>
  (error as { code?: number } | undefined)?.code === 401
