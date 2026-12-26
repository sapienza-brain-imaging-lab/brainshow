import { join } from 'node:path'
import type {
  AccessPlugin,
  AccessPolicy,
  CreatePlugin,
  Login
} from '../../access/types'
import { readEnv, requireEnv } from '../../env'
import { logger } from '../../logger'
import { findUser, followUserList, readUserList } from './list'
import { createPasswordLogin } from './login'
import { createOidc, type OidcOptions } from './oidc'
import { isPasswordHash } from './password'
import { createSessions, type UsersIdentity } from './sessions'

export const ACCESS_USERS_FILE = 'access_users.tsv'

export type UsersOptions = {
  /** Without it, users can only log in with a password */
  oidc?: OidcOptions
  /**
   * File with the list of who can add and remove datasets, with the columns "user"
   * and "credential" (default: nobody)
   */
  adminsFile?: string
}

/** Only the listed users can see the dataset, after logging in */
const usersPolicy: AccessPolicy<UsersIdentity> = {
  kind: 'users',
  description: 'Listed users',
  file: ACCESS_USERS_FILE,
  async read(path) {
    const list = await readUserList(path, ['user', 'credential', 'role'])
    if (list.length === 0) logger.warn(`${path} does not contain any user`)
    return (identity) => {
      const rows = findUser(list, identity)
      if (rows.length === 0) return
      return { canEdit: rows.every(({ role }) => role === 'read-write') }
    }
  }
}

/** Each dataset has a list of users, who must log in to see it */
export const usersPlugin =
  ({ oidc, adminsFile }: UsersOptions = {}): CreatePlugin =>
  async ({ publicUrl, getFolders }): Promise<AccessPlugin<UsersIdentity>> => {
    if (oidc && publicUrl === undefined)
      throw new Error('The login with a provider requires the public URL')
    // A mistake must be noticed on start; later, the last changes count
    if (adminsFile) await readUserList(adminsFile, ['user', 'credential'])
    const getAdmins = adminsFile ? followUserList(adminsFile) : async () => []

    /** Of all the datasets, and of the administrators */
    const lists = new Map<string, ReturnType<typeof followUserList>>()
    const getLists = async () => {
      const paths = (await getFolders()).map((folder) =>
        join(folder, ACCESS_USERS_FILE)
      )
      for (const path of lists.keys())
        if (!paths.includes(path)) lists.delete(path)
      for (const path of paths)
        if (!lists.has(path)) lists.set(path, followUserList(path, true))
      return Promise.all([
        getAdmins(),
        ...[...lists.values()].map((get) => get())
      ])
    }

    const sessions = createSessions(publicUrl)
    const loginWithPassword = createPasswordLogin(getLists, sessions)
    const handleOidc =
      oidc && publicUrl !== undefined
        ? await createOidc(oidc, publicUrl, sessions)
        : undefined
    return {
      name: 'users',
      policies: [usersPolicy],
      identify: ({ cookie }) => sessions.identify(cookie),
      forget: sessions.forget,
      canManage: async (identity) =>
        findUser(await getAdmins(), identity).length > 0,
      async getLogins() {
        const logins: Login[] = oidc ? ['redirect'] : []
        const hasPasswords =
          !oidc ||
          (await getLists())
            .flat()
            .some(({ credential }) => isPasswordHash(credential))
        return hasPasswords ? [...logins, 'password'] : logins
      },
      async handle(request, home) {
        const route = `${request.method} ${new URL(request.url).pathname}`
        if (route === 'POST /auth/login') return loginWithPassword(request)
        if (route === 'POST /auth/logout')
          return sessions.close(request.headers.get('cookie'))
        return handleOidc?.(request, home)
      }
    }
  }

export function readUsersOptions(): UsersOptions {
  const names = ['ISSUER', 'CLIENT_ID', 'CLIENT_SECRET']
  const hasOidc = names.some((name) => readEnv(`BIDS_OIDC_${name}`))
  return {
    oidc: hasOidc
      ? {
          issuer: requireEnv('BIDS_OIDC_ISSUER'),
          clientId: requireEnv('BIDS_OIDC_CLIENT_ID'),
          clientSecret: readEnv('BIDS_OIDC_CLIENT_SECRET')
        }
      : undefined,
    adminsFile: process.env.BIDS_ADMINS_FILE || undefined
  }
}
