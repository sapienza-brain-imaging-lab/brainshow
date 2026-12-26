import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { text } from 'node:stream/consumers'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

export type Claims = { sub: string; [name: string]: unknown }

/** A minimal OpenID provider, where the user is always already logged in */
export async function startProvider() {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const codes = new Map<string, URLSearchParams>()
  let issuer = ''
  let claims: Claims = { sub: '' }
  const http = createServer(async (req, res) => {
    const url = new URL(req.url!, issuer)
    const json = (data: object) =>
      res.setHeader('content-type', 'application/json').end(JSON.stringify(data))
    if (url.pathname === '/.well-known/openid-configuration')
      json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256']
      })
    else if (url.pathname === '/jwks')
      json({ keys: [{ ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'k' }] })
    else if (url.pathname === '/authorize') {
      const code = crypto.randomUUID()
      codes.set(code, url.searchParams)
      const location = new URL(url.searchParams.get('redirect_uri')!)
      location.searchParams.set('code', code)
      location.searchParams.set('state', url.searchParams.get('state')!)
      res.writeHead(302, { location: location.href }).end()
    } else if (url.pathname === '/token') {
      const body = new URLSearchParams(await text(req))
      const login = codes.get(body.get('code')!)!
      json({
        access_token: 'token',
        token_type: 'Bearer',
        id_token: await new SignJWT({ nonce: login.get('nonce'), ...claims })
          .setProtectedHeader({ alg: 'RS256', kid: 'k' })
          .setIssuer(issuer)
          .setAudience('client')
          .setIssuedAt()
          .setExpirationTime('5m')
          .sign(privateKey)
      })
    }
  })
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  issuer = `http://127.0.0.1:${(http.address() as AddressInfo).port}`

  /** Logs in at the given server, as a browser would do */
  async function login(base: string, user: Claims, path = '') {
    claims = user
    const start = await get(`${base}${path}/auth/login`)
    const authorize = await get(start.headers.get('location')!)
    const callback = authorize.headers.get('location')!
    return { callback, response: await get(callback, cookies(start)) }
  }
  return { issuer, login, close: () => http.close() }
}

export const get = (url: string, cookie = '') =>
  fetch(url, { redirect: 'manual', headers: { cookie } })

export const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .filter((cookie) => !cookie!.endsWith('='))
    .join('; ')

/** The public URL must be known in advance: finds a free port */
export async function getFreePort() {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise((resolve) => probe.close(resolve))
  return port
}

/** A list of administrators, with a single one, in a folder of its own */
export async function writeAdmins(email = 'admin@example.org') {
  const path = join(await mkdtemp(join(tmpdir(), 'bids-admins-')), 'admins.tsv')
  await writeFile(path, `user\tcredential\n${email}\toidc\n`)
  return path
}
