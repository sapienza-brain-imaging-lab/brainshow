import { json } from '../../http/json'
import { logger } from '../../logger'
import { ExpiringMap } from './expiring'
import type { UserList } from './list'
import { checkPassword, isPasswordHash, unknownHash } from './password'
import type { Sessions } from './sessions'

/** For each user, within these minutes from the last one */
const maxFailures = 10
const blockMinutes = 10
/** Checking a password is slow on purpose: they wait for each other */
const maxWaiting = 20

/**
 * Login with a name and a password, which must be the one of at least a list.
 * Returns a function that handles the request.
 */
export function createPasswordLogin(
  getLists: () => Promise<UserList[]>,
  sessions: Sessions
) {
  const failures = new ExpiringMap<{ count: number }>(blockMinutes * 60)
  let queue: Promise<unknown> = Promise.resolve()
  let waiting = 0

  async function check(name: string, password: string) {
    const key = name.toLowerCase()
    const count = failures.get(key)?.count ?? 0
    if (count >= maxFailures)
      return refuse(
        429,
        `Too many attempts: try again in ${blockMinutes} minutes`
      )
    const hashes = new Set(
      (await getLists())
        .flat()
        .filter(
          ({ user, credential }) => user === key && isPasswordHash(credential)
        )
        .map(({ credential }) => credential)
    )
    const credentials: string[] = []
    for (const hash of hashes)
      if (await checkPassword(password, hash)) credentials.push(hash)
    if (hashes.size === 0) await checkPassword(password, unknownHash)
    if (credentials.length === 0) {
      // Added again, as the most recent
      failures.delete(key)
      failures.set(key, { count: count + 1 })
      // Without the name: it may be a password, typed in the wrong place
      logger.warn('Login failed: wrong user or password')
      return refuse(401, 'Wrong user or password')
    }
    failures.delete(key)
    logger.info(`Login: ${key}`)
    const user = { id: `password:${key}`, name: key }
    return new Response(null, {
      status: 204,
      headers: { 'set-cookie': sessions.open({ user, credentials }) }
    })
  }

  return async (request: Request) => {
    // Other types could be sent by the forms of other websites
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return refuse(415, 'The content must be in JSON format')
    const data = await request.json().catch(() => undefined)
    const { user, password } = data ?? {}
    if (typeof user !== 'string' || typeof password !== 'string')
      return refuse(400, 'Please specify the user and the password')
    if (waiting >= maxWaiting)
      return refuse(503, 'Too many users are logging in: try again later')
    waiting++
    const result = queue.then(() => check(user.trim(), password))
    queue = result.catch(() => {})
    return result.finally(() => {
      waiting--
    })
  }
}

const refuse = (status: number, message: string) => json({ message }, status)
