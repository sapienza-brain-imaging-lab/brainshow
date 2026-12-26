import { stat } from 'node:fs/promises'
import { logger } from '../../logger'
import { readRows } from '../../readers'
import { isPasswordHash } from './password'
import type { UsersIdentity } from './sessions'

type ListedUser = {
  /** In lower case */
  user: string
  /** "oidc" for those who log in with the provider, or the hash of a password */
  credential: string
  role?: string
}

export type UserList = ListedUser[]

const roles = ['read-only', 'read-write']

/**
 * Reads a table of users, with the columns "user", "credential" and, for those
 * of a dataset, "role". Rows that are not valid are ignored, with a warning.
 */
export async function readUserList(
  path: string,
  columns: (keyof ListedUser)[],
  quiet = false
): Promise<UserList> {
  const [headers = [], ...rows] = await readRows(path)
  const missing = columns.filter((column) => !headers.includes(column))
  if (missing.length > 0) throw new Error(`missing columns: ${missing.join()}`)
  const users: UserList = []
  for (const row of rows) {
    const get = (column: string) => row[headers.indexOf(column)] ?? ''
    const user = get('user').toLowerCase()
    const credential = get('credential')
    const role = columns.includes('role') ? get('role') : undefined
    const problem = findProblem({ user, credential, role })
    if (!problem) users.push({ user, credential, role })
    else if (!quiet)
      logger.warn(`${path}: "${user}" was ignored, as ${problem}`)
  }
  return users
}

function findProblem({ user, credential, role }: ListedUser) {
  if (user === '') return 'the name is missing'
  if (credential === 'oidc') {
    if (!/^[^\s@]+@[^\s@]+$/.test(user))
      return 'the user is not an e-mail address'
  } else if (!isPasswordHash(credential))
    // Without repeating it: it may be a password
    return 'the credential is neither "oidc" nor made by --hash-password'
  if (role !== undefined && !roles.includes(role))
    return `the role is not ${roles.join(' or ')}`
  return undefined
}

/**
 * The rows of somebody who logged in; usually one, or none. A password is only valid
 * for the rows that contain it: whoever writes a list cannot choose the one of
 * somebody else for the other lists.
 */
export function findUser(list: UserList, identity?: UsersIdentity) {
  if (!identity) return []
  const { user, credentials } = identity
  const name = (credentials ? user.name : user.email)?.toLowerCase()
  return list.filter(
    (row) =>
      row.user === name &&
      (credentials
        ? credentials.includes(row.credential)
        : row.credential === 'oidc')
  )
}

/**
 * Reads a list again whenever its file changes. If it cannot, it is empty. Problems
 * are not in the log if "quiet", for the files that the server also reads by itself.
 */
export function followUserList(path: string, quiet = false) {
  let version: string | undefined
  let users: UserList = []
  return async () => {
    try {
      const { mtimeMs, ctimeMs, size, ino } = await stat(path)
      const current = [mtimeMs, ctimeMs, size, ino].join()
      if (current !== version) {
        users = await readUserList(path, ['user', 'credential'], quiet)
        version = current
      }
    } catch (error) {
      const { message } = error as Error
      if (message !== version && !quiet)
        logger.error(`Cannot read ${path}: ${message}`)
      version = message
      users = []
    }
    return users
  }
}
