import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { isUnauthorized } from '../src/client/api/auth'
import { createBidsClient } from '../src/client/api/client'
import { ACCESS_USERS_FILE, startServer, usersPlugin } from '../src/server'
import { parsePublicUrl } from '../src/server/http/public-url'
import { createDataset } from './fixture'
import { type Claims, cookies, get, getFreePort, startProvider, writeAdmins } from './provider'

let provider: Awaited<ReturnType<typeof startProvider>>
let dataset: Awaited<ReturnType<typeof createDataset>>
let server: Awaited<ReturnType<typeof startServer>>
let base: string
let adminsFile: string

const anonymous = {
  isOpen: false,
  logins: ['redirect'],
  subjects: [],
  canManage: false,
  isRefused: false,
  extensions: []
}
const me = { sub: '1', name: 'Me', email: 'me@example.org', email_verified: true }
const login = async (user: Claims) =>
  cookies((await provider.login(base, user)).response)
const count = async (cookie = '', url = base) => {
  const response = await get(`${url}/api/bids/datasets`, cookie)
  expect(response.status).toBe(200)
  return (await response.json()).total
}
const getStatus = async (cookie = '') => {
  const response = await get(`${base}/auth/status`, cookie)
  return { response, status: await response.json() }
}

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  dataset = await createDataset()
  await writeFile(join(dataset.root, ACCESS_USERS_FILE), 'user\tcredential\trole\nme@example.org\toidc\tread-only\n')
  provider = await startProvider()
  adminsFile = await writeAdmins()
  const port = await getFreePort()
  base = `http://127.0.0.1:${port}`
  server = await startServer({
    folders: [dataset.root],
    database: ':memory:',
    port,
    publicUrl: base,
    plugins: [
      usersPlugin({
        oidc: { issuer: provider.issuer, clientId: 'client', clientSecret: 'secret' },
        adminsFile
      })
    ]
  })
})

afterAll(async () => {
  await server.close()
  provider.close()
  await dataset.remove()
  await rm(dirname(adminsFile), { recursive: true })
})

test('shows the dataset to a listed user, until logout', async () => {
  expect(await count()).toBe(0)
  expect((await getStatus()).status).toEqual(anonymous)
  const { response } = await provider.login(base, me)
  expect(response.headers.get('location')).toBe('/')
  expect(response.headers.getSetCookie().at(-1)).toContain('HttpOnly')
  const session = cookies(response)
  expect(await count(session)).toBe(1)
  expect((await getStatus(session)).status).toEqual({
    ...anonymous,
    user: { id: '1', name: 'Me', email: 'me@example.org' }
  })
  await fetch(`${base}/auth/logout`, {
    method: 'POST',
    headers: { cookie: session }
  })
  expect((await get(`${base}/api/bids/datasets`, session)).status).toBe(401)
})

test('tells expired sessions from missing ones, and forgets them', async () => {
  const cookie = 'bids_session=expired'
  for (const path of ['bids/datasets', 'bids/files/x', 'bids/monitored', 'events'])
    expect((await get(`${base}/api/${path}`, cookie)).status).toBe(401)
  const { response, status } = await getStatus(cookie)
  expect(status).toEqual(anonymous)
  expect(response.headers.getSetCookie()).toEqual([
    expect.stringMatching(/^bids_session=;.*Max-Age=0/)
  ])
})

test('other users can log in, but see nothing', async () => {
  expect(
    await count(await login({ sub: '2', email: 'x@example.org', email_verified: true }))
  ).toBe(0)
  // Not verified: anybody could have written it
  const unverified = await login({ sub: '3', email: 'me@example.org' })
  expect(await count(unverified)).toBe(0)
  expect((await getStatus(unverified)).status.user).toEqual({
    id: '3',
    name: 'me@example.org'
  })
})

test('nobody can fill the memory with sessions', async () => {
  const first = await login(me)
  for (let i = 0; i < 10; i++) await login(me)
  expect((await get(`${base}/api/bids/datasets`, first)).status).toBe(401)
  expect(await count(await login(me))).toBe(1)
})

test('only lets administrators manage the datasets', async () => {
  const url = `${base}/api/bids/monitored`
  const { id } = server.manager.list()[0]!
  for (const cookie of ['', await login(me)]) {
    expect((await get(url, cookie)).status).toBe(403)
    const attempt = await fetch(url, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ path: dataset.root })
    })
    expect(attempt.status).toBe(403)
    const removal = await fetch(`${url}/${id}`, {
      method: 'DELETE',
      headers: { cookie }
    })
    expect(removal.status).toBe(403)
  }
  expect(server.manager.list()).toHaveLength(1)

  const admin = await login({ sub: '9', email: 'admin@example.org', email_verified: true })
  const list = await get(url, admin)
  expect(list.status).toBe(200)
  expect((await list.json())[0]).toMatchObject({ id, visibleTo: 'Listed users' })
  expect((await getStatus(admin)).status.canManage).toBe(true)
  // They can list the folders, but not read the data
  expect(await count(admin)).toBe(0)

  // The list can change without a restart
  await writeFile(adminsFile, 'user\tcredential\n')
  expect((await get(url, admin)).status).toBe(403)
  await rm(adminsFile)
  expect((await get(url, admin)).status).toBe(403)
  await writeFile(adminsFile, 'user\tcredential\nadmin@example.org\toidc\n')
  expect((await get(url, admin)).status).toBe(200)
})

test('rejects logins started elsewhere', async () => {
  const start = await get(`${base}/auth/login`)
  const authorize = await get(start.headers.get('location')!)
  const stolen = await get(authorize.headers.get('location')!)
  expect(stolen.headers.get('location')).toBe('/?login=expired')
})

test.each([
  ['', '', '__Host-bids_session', '/'],
  // The proxy can either keep or remove the folder
  ['/some/folder', '/some/folder', '__Secure-bids_session', '/some/folder'],
  ['/some/folder', '', '__Secure-bids_session', '/some/folder']
])('works behind an https proxy (folder "%s", forwarded as "%s")', async (folder, forwarded, cookieName, cookiePath) => {
  const ui = await mkdtemp(join(tmpdir(), 'bids-ui-'))
  await writeFile(
    join(ui, 'index.html'),
    '<html><head><base href="/" /></head></html>'
  )
  const proxied = await startServer({
    folders: [dataset.root],
    database: ':memory:',
    port: 0,
    // The same services are available to all the interfaces
    ui: { one: ui, two: ui },
    publicUrl: `https://bids.example.org${folder}`,
    plugins: [
      usersPlugin({
        oidc: { issuer: provider.issuer, clientId: 'client', clientSecret: 'secret' }
      })
    ]
  })
  try {
    // As forwarded by a proxy that replaces the host name
    const local = `http://127.0.0.1:${proxied.port}${forwarded}`
    const start = await get(`${local}/two/auth/login`)
    const authorize = await get(start.headers.get('location')!)
    const callback = new URL(authorize.headers.get('location')!)
    expect(callback.origin).toBe('https://bids.example.org')
    expect(callback.pathname).toBe(`${folder}/auth/callback`)
    const response = await get(
      `${local}/auth/callback${callback.search}`,
      cookies(start)
    )
    // Back to the page where the login was started
    expect(response.headers.get('location')).toBe(`${folder}/two/`)
    const cookie = response.headers.getSetCookie().at(-1)
    expect(cookie).toMatch(/; Secure$/)
    expect(cookie).toContain(`${cookieName}=`)
    expect(cookie).toContain(`; Path=${cookiePath};`)
    for (const path of ['', '/one', '/two'])
      expect(await count('', `${local}${path}`)).toBe(0)
    for (const path of ['/one', '/one/', '/one/datasets/x/images'])
      expect(await (await get(`${local}${path}`)).text()).toContain(
        `<base href="${folder}/one/" />`
      )
    const root = await get(`${local}/`)
    expect(root.headers.get('location')).toBe(`${folder}/one/`)
    expect((await get(`${local}/three`)).status).toBe(404)
  } finally {
    await proxied.close()
    await rm(ui, { recursive: true })
  }
})

test('rejects unsuitable options', async () => {
  expect(parsePublicUrl('https://example.org/folder/').basePath).toBe('/folder')
  expect(() => parsePublicUrl('http://example.org')).toThrow('https')
  expect(() => parsePublicUrl('https://example.org/api')).toThrow('folder')
  const oidc = { issuer: provider.issuer, clientId: 'client' }
  const database = ':memory:'
  await expect(
    startServer({ database, plugins: [usersPlugin({ oidc })] })
  ).rejects.toThrow('public URL')
  await expect(
    startServer({
      database,
      publicUrl: base,
      plugins: [usersPlugin({ oidc, adminsFile: '/nothing.tsv' })]
    })
  ).rejects.toThrow('ENOENT')
  await expect(startServer({ database, ui: { api: '.' } })).rejects.toThrow(
    'Invalid name'
  )
})

describe('client', () => {
  test('reads the status and logs out', async () => {
    const cookie = await login(me)
    const { auth, service } = createBidsClient(base)
    expect(await auth.status()).toEqual(anonymous)

    // Node does not keep cookies, unlike browsers
    const original = globalThis.fetch
    const spy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url, init) =>
        original(url, { ...init, headers: { cookie } })
      )
    expect((await auth.status()).user?.name).toBe('Me')
    await auth.logout()
    const error = await service('bids/datasets')
      .find()
      .catch((error) => error)
    expect(isUnauthorized(error)).toBe(true)
    expect(await auth.status()).toEqual(anonymous)
    spy.mockRestore()
  })

  test('tells why a login failed', () => {
    const { auth } = createBidsClient(base)
    expect(auth.loginUrl).toBe(`${base}/auth/login`)
    expect(auth.getLoginError('?login=expired')).toBe('expired')
    expect(auth.getLoginError('?login=<other>')).toBeUndefined()
    expect(auth.getLoginError('')).toBeUndefined()
  })
})
