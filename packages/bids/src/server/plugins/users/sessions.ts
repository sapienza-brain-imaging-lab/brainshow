import { randomBytes } from 'node:crypto'
import { NotAuthenticated } from 'feathers/errors'
import type { User } from '../../access/types'
import { parsePublicUrl } from '../../http/public-url'
import { ExpiringMap } from './expiring'

/** Somebody who logged in, with the provider or with a password */
export type UsersIdentity = {
  user: User
  /** Those who used a password: the credentials in the lists that it matches */
  credentials?: string[]
}

/** For each user, so that nobody can fill the memory */
const maxSessions = 10

/** Longer than sessions, to tell those that expired from missing logins */
const cookieDays = 30

export type Sessions = ReturnType<typeof createSessions>

/** Sessions in memory, whose ID is in a cookie */
export function createSessions(publicUrl: string | undefined, hours = 12) {
  const { basePath, secure } =
    publicUrl === undefined
      ? { basePath: '', secure: false }
      : parsePublicUrl(publicUrl)
  const sessions = new ExpiringMap<UsersIdentity>(hours * 3600)
  // In a folder, cookies must not reach the other apps of the same website
  const prefix = !secure ? '' : basePath ? '__Secure-' : '__Host-'
  const name = `${prefix}bids_session`

  /** Value of "set-cookie" */
  const setCookie = (name: string, value: string, maxAge: number) =>
    `${name}=${value}; Path=${basePath || '/'}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  const forget = () => setCookie(name, '', 0)

  return {
    prefix,
    setCookie,
    /** Returns the value of "set-cookie" */
    open(identity: UsersIdentity) {
      const id = randomBytes(32).toString('base64url')
      sessions.set(id, identity)
      sessions.limit(maxSessions, ({ user }) => user.id === identity.user.id)
      return setCookie(name, id, cookieDays * 24 * 3600)
    },
    identify(cookie?: string | null): UsersIdentity | undefined {
      const id = readCookie(cookie, name)
      if (!id) return
      const session = sessions.get(id)
      if (!session) throw new NotAuthenticated('Please log in again')
      return { user: session.user, credentials: session.credentials }
    },
    forget,
    close(cookie?: string | null) {
      sessions.delete(readCookie(cookie, name))
      return new Response(null, {
        status: 204,
        headers: { 'set-cookie': forget() }
      })
    }
  }
}

export function readCookie(header: string | null | undefined, name: string) {
  return header
    ?.split(';')
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1)
}
