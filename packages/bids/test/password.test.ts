import { rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { createBidsClient } from '../src/client/api/client'
import { ACCESS_USERS_FILE, startServer, usersPlugin } from '../src/server'
import { hashPassword } from '../src/server/plugins/users/password'
import { createDataset } from './fixture'
import { cookies, startProvider, writeAdmins } from './provider'

const password = 'correct horse battery'
let hash: string
let datasets: Awaited<ReturnType<typeof createDataset>>[]
let adminsFile: string
let server: Awaited<ReturnType<typeof startServer>>
let base: string
let ids: string[]

const write = (index: number, rows: string[][]) =>
  writeFile(
    join(datasets[index]!.root, ACCESS_USERS_FILE),
    [['user', 'credential', 'role'], ...rows]
      .map((row) => `${row.join('\t')}\n`)
      .join('')
  )
const post = (user: unknown, password: unknown, headers = {}) =>
  fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ user, password })
  })
const login = async (user: string, text = password) => {
  const response = await post(user, text)
  expect(response.status).toBe(204)
  return cookies(response)
}
const request = (path: string, cookie = '', init?: RequestInit) =>
  fetch(`${base}${path}`, { ...init, headers: { cookie } })
/** The datasets that can be seen */
const see = async (cookie?: string) => {
  const { data } = await (await request('/api/bids/datasets', cookie)).json()
  return data.map(({ id }: { id: string }) => ids.indexOf(id)).sort()
}

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  hash = await hashPassword(password)
  datasets = [await createDataset(), await createDataset()]
  adminsFile = await writeAdmins()
  await writeFile(adminsFile, `user\tcredential\nboss\t${hash}\n`)
  // Also without a public address
  server = await startServer({
    folders: datasets.map(({ root }) => root),
    database: ':memory:',
    port: 0,
    plugins: [usersPlugin({ adminsFile })]
  })
  base = `http://localhost:${server.port}`
  ids = datasets.map(
    ({ root }) => server.manager.list().find(({ path }) => path === root)!.id
  )
})

beforeEach(async () => {
  await write(0, [['anna', hash, 'read-write']])
  await write(1, [])
})

afterAll(async () => {
  await server.close()
  for (const { remove } of datasets) await remove()
  await rm(dirname(adminsFile), { recursive: true })
})

test('users log in with a password, until logout', async () => {
  const session = await login(' Anna ')
  expect([await see(session), await see()]).toEqual([[0], []])
  const status = await (await request('/auth/status', session)).json()
  expect(status).toMatchObject({
    logins: ['password'],
    user: { name: 'anna' },
    canManage: false
  })
  const dataset = await request(`/api/bids/datasets/${ids[0]}`, session)
  expect(await dataset.json()).toMatchObject({ canEdit: true })
  await request('/auth/logout', session, { method: 'POST' })
  expect((await request('/api/bids/datasets', session)).status).toBe(401)
})

test('refuses wrong passwords, without telling which users exist', async () => {
  const messages = new Set()
  for (const [user, text] of [
    ['anna', 'wrong password'],
    ['anna', hash],
    ['nobody', password],
    ['', '']
  ]) {
    const response = await post(user, text)
    expect(response.status).toBe(401)
    expect(response.headers.has('set-cookie')).toBe(false)
    messages.add((await response.json()).message)
  }
  expect(messages.size).toBe(1)
  expect((await post('anna', { $ne: '' })).status).toBe(400)
  expect((await post('anna', undefined)).status).toBe(400)
})

test('other websites cannot send a login', async () => {
  for (const headers of [
    { origin: 'https://evil.example' },
    { 'sec-fetch-site': 'cross-site' }
  ])
    expect((await post('anna', password, headers)).status).toBe(403)
  const headers = { 'content-type': 'text/plain' }
  expect((await post('anna', password, headers)).status).toBe(415)
})

test('a password is only valid for the lists that contain it', async () => {
  // Whoever writes the second list pretends to know the password of Anna
  const other = 'another password'
  const otherHash = await hashPassword(other)
  await write(1, [
    ['anna', otherHash, 'read-write'],
    ['boss', otherHash, 'read-write']
  ])
  expect(await see(await login('anna', other))).toEqual([1])
  expect(await see(await login('anna'))).toEqual([0])
  const boss = await login('boss', other)
  expect((await request('/api/bids/monitored', boss)).status).toBe(403)
  // The same credential can be copied to several lists
  await write(1, [['anna', hash, 'read-only']])
  expect(await see(await login('anna'))).toEqual([0, 1])
})

test('changes of the lists have an immediate effect', async () => {
  const session = await login('anna')
  await write(1, [['anna', hash, 'read-only']])
  expect(await see(session)).toEqual([0, 1])
  // A new password also ends the sessions
  await write(0, [['anna', await hashPassword('a new password'), 'read-only']])
  expect(await see(session)).toEqual([1])
  expect(await see(await login('anna', 'a new password'))).toEqual([0])
})

test('a name with a password is not an address of the provider', async () => {
  await write(0, [['me@example.org', hash, 'read-only']])
  await write(1, [['me@example.org', 'oidc', 'read-only']])
  expect(await see(await login('me@example.org'))).toEqual([0])

  const provider = await startProvider()
  const oidc = { issuer: provider.issuer, clientId: 'client', clientSecret: 'secret' }
  const start = (publicUrl: string) =>
    startServer({
      folders: datasets.map(({ root }) => root),
      database: ':memory:',
      port: 0,
      publicUrl,
      plugins: [usersPlugin({ oidc })]
    })
  const both = await start('https://bids.example.org')
  try {
    const url = `http://localhost:${both.port}`
    const { auth } = createBidsClient(url)
    expect((await auth.status()).logins).toEqual(['redirect', 'password'])
    // Not proposed, if there is not any
    await write(0, [])
    expect((await auth.status()).logins).toEqual(['redirect'])
  } finally {
    await both.close()
    provider.close()
  }
})

test('administrators can have a password', async () => {
  const boss = await login('boss')
  expect((await request('/api/bids/monitored', boss)).status).toBe(200)
  expect(await see(boss)).toEqual([])
})

test('the client tells why the login failed', async () => {
  const { auth } = createBidsClient(base)
  await expect(auth.loginWithPassword('anna', 'wrong')).rejects.toThrow(
    'Wrong user or password'
  )
  await expect(auth.loginWithPassword('anna', password)).resolves.toBeUndefined()
})

test('blocks a user after too many attempts, not the others', async () => {
  for (let i = 0; i < 10; i++)
    expect((await post('victim', `wrong ${i}`)).status).toBe(401)
  expect((await post('VICTIM', password)).status).toBe(429)
  await login('anna')
})

test('hashes are different, and passwords cannot be short', async () => {
  expect(await hashPassword(password)).not.toBe(hash)
  await expect(hashPassword('short')).rejects.toThrow('at least 12')
})
