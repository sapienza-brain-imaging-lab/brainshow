import * as oidc from 'openid-client'
import type { User } from '../../access/types'
import { checkUrl, parsePublicUrl } from '../../http/public-url'
import { logger } from '../../logger'
import { ExpiringMap } from './expiring'
import { readCookie, type Sessions } from './sessions'

export type OidcOptions = {
  /** OpenID Connect provider, e.g. https://accounts.google.com */
  issuer: string
  clientId: string
  clientSecret?: string
}

type Login = { verifier: string; nonce: string; home: string }

/**
 * Login with an OpenID Connect provider, such as Google. Anybody who has an
 * account there can log in: what they can see depends on the datasets. Returns
 * a function that handles its requests.
 */
export async function createOidc(
  options: OidcOptions,
  publicUrl: string,
  sessions: Sessions
) {
  const { clientId, clientSecret } = options
  const { prefix, setCookie } = sessions
  const issuer = checkUrl('The issuer', options.issuer)
  const { origin, basePath } = parsePublicUrl(publicUrl)
  const redirectUri = `${origin}${basePath}/auth/callback`
  const config = await oidc.discovery(
    issuer,
    clientId,
    clientSecret,
    clientSecret ? undefined : oidc.None(),
    issuer.protocol === 'http:'
      ? { execute: [oidc.allowInsecureRequests] }
      : undefined
  )

  const logins = new ExpiringMap<Login>(600, 1000)
  const loginCookie = `${prefix}bids_login`

  const redirect = (location: string, cookies: string[] = []) => {
    const headers = new Headers({ location, 'cache-control': 'no-store' })
    for (const cookie of cookies) headers.append('set-cookie', cookie)
    return new Response(null, { status: 302, headers })
  }

  async function login(home: string) {
    const verifier = oidc.randomPKCECodeVerifier()
    const state = oidc.randomState()
    const nonce = oidc.randomNonce()
    logins.set(state, { verifier, nonce, home })
    const url = oidc.buildAuthorizationUrl(config, {
      redirect_uri: redirectUri,
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      nonce
    })
    return redirect(url.href, [setCookie(loginCookie, state, 600)])
  }

  async function callback(request: Request, root: string) {
    // The cookie ensures that the login was started by this same browser
    const state = readCookie(request.headers.get('cookie'), loginCookie)
    const pending = logins.get(state)
    if (!state || !pending) return redirect(`${root}?login=expired`)
    logins.delete(state)
    const { home } = pending
    const forget = setCookie(loginCookie, '', 0)
    let claims: oidc.IDToken
    try {
      const currentUrl = new URL(redirectUri)
      currentUrl.search = new URL(request.url).search
      const tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
        pkceCodeVerifier: pending.verifier,
        expectedState: state,
        expectedNonce: pending.nonce,
        idTokenExpected: true
      })
      claims = tokens.claims()!
    } catch (error) {
      logger.warn('Login failed:', (error as Error).message)
      return redirect(`${home}?login=failed`, [forget])
    }
    // Some providers let users write any address, without checking it
    const email =
      claims.email_verified === true && typeof claims.email === 'string'
        ? claims.email
        : undefined
    const user: User = {
      id: claims.sub,
      name: String(claims.name ?? claims.email ?? claims.sub),
      ...(email && { email })
    }
    logger.info(`Login: ${email ?? `sub:${user.id}`}`)
    return redirect(home, [forget, sessions.open({ user })])
  }

  return async (request: Request, home: string) => {
    const route = `${request.method} ${new URL(request.url).pathname}`
    if (route === 'GET /auth/login') return login(home)
    if (route === 'GET /auth/callback') return callback(request, home)
    return undefined
  }
}
