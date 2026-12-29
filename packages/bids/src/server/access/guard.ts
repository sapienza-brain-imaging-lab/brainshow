import type { AuthStatus } from '../../shared'
import { json } from '../http/json'
import type { AccessControl, Identities } from './control'
import type { Access, AccessPlugin, RequestHeaders } from './types'

export type Permissions = {
  access: Access
  /** Whether datasets can be added and removed */
  canManage: boolean
}

export type GuardOptions = {
  control: AccessControl
  /** Nobody can add or remove datasets and derivatives */
  readOnly: boolean
  viewerUrl?: string
  /** Names of those of the server */
  extensions: string[]
}

/** Tells what each request is allowed to do */
export class Guard {
  constructor(private readonly options: GuardOptions) {}

  get readOnly() {
    return this.options.readOnly
  }

  /** Throws NotAuthenticated if the credentials are no longer valid */
  async check(headers: RequestHeaders): Promise<Permissions> {
    const { access, canManage } = await this.resolve(headers, (_, error) => {
      throw error
    })
    return { access, canManage }
  }

  /** Handles the requests under /auth */
  async handle(request: Request, home: string): Promise<Response> {
    const route = `${request.method} ${new URL(request.url).pathname}`
    if (route === 'GET /auth/status') return this.getStatus(request)
    for (const plugin of this.options.control.plugins) {
      const response = await plugin.handle?.(request, home)
      if (response) return response
    }
    return json({ message: 'Not found' }, 404)
  }

  /** After onRefused, the credentials for that plugin are ignored */
  private async resolve(
    headers: RequestHeaders,
    onRefused: (plugin: AccessPlugin, error: unknown) => void
  ) {
    const { control, readOnly } = this.options
    const { plugins, isLocal } = control
    const identities: Identities = new Map()
    for (const plugin of plugins)
      try {
        const identity = plugin.identify?.(headers)
        if (identity) identities.set(plugin, identity)
      } catch (error) {
        onRefused(plugin, error)
      }
    let result = await control.resolve(identities)
    const { size } = identities
    for (const [plugin, identity] of [...identities])
      try {
        plugin.verify?.(identity, result.subjects.get(plugin) ?? [])
      } catch (error) {
        onRefused(plugin, error)
        identities.delete(plugin)
      }
    if (identities.size < size) result = await control.resolve(identities)
    const isManager = plugins.some(({ canManage }) => canManage)
      ? (
          await Promise.all(
            [...identities].map(([plugin, identity]) =>
              plugin.canManage?.(identity)
            )
          )
        ).includes(true)
      : isLocal
    return {
      access: result.access,
      canManage: isManager && !readOnly,
      identities
    }
  }

  private async getStatus({ headers }: Request) {
    const { control, viewerUrl, extensions } = this.options
    const forgotten: string[] = []
    let isRefused = false
    const { access, canManage, identities } = await this.resolve(
      {
        cookie: headers.get('cookie'),
        authorization: headers.get('authorization')
      },
      (plugin) => {
        if (plugin.forget) forgotten.push(plugin.forget())
        else isRefused = true
      }
    )
    const logins = await Promise.all(
      control.plugins.map((plugin) => plugin.getLogins?.() ?? [])
    )
    const response = json({
      isOpen: control.isOpen,
      logins: logins.flat(),
      user: [...identities.values()].find(({ user }) => user)?.user,
      subjects: access === 'everything' ? [] : access.subjects,
      canManage,
      isRefused,
      viewerUrl,
      extensions
    } satisfies AuthStatus)
    for (const value of forgotten) response.headers.append('set-cookie', value)
    return response
  }
}
