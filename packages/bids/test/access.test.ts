import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi
} from 'vitest'
import { isUnauthorized } from '../src/client/api/auth'
import { createBidsClient } from '../src/client/api/client'
import { ACCESS_USERS_FILE, startServer, usersPlugin } from '../src/server'
import { addFile, createDataset } from './fixture'
import testPlugin, { PUBLIC_FILE, SUBJECT_FILE } from './plugin'
import { cookies, getFreePort, startProvider, writeAdmins } from './provider'

const files = [SUBJECT_FILE, ACCESS_USERS_FILE, PUBLIC_FILE]

/** Content of a file with these users and roles */
const listUsers = (...users: [string, string][]) =>
  `user\tcredential\trole\n${users.map(([user, role]) => `${user}\toidc\t${role}\n`).join('')}`

type Dataset = Awaited<ReturnType<typeof createDataset>>
let adminsFile: string
let provider: Awaited<ReturnType<typeof startProvider>>
let first: Dataset
let second: Dataset
let server: Awaited<ReturnType<typeof startServer>>
let base: string
let ids: string[]

const write = (file: string, text = '', { root } = first) =>
  writeFile(join(root, file), text)
const fetchAs = (path: string, headers: Record<string, string> = {}) =>
  fetch(`${base}/api/${path}`, { headers })
/** The datasets that can be seen */
async function see(headers?: Record<string, string>) {
  const response = await fetchAs('bids/datasets', headers)
  expect(response.status).toBe(200)
  const { data } = await response.json()
  return data.map(({ id }: { id: string }) => ids.indexOf(id)).sort()
}
const login = async (email: string) => {
  const user = { sub: email, email, email_verified: true }
  return { cookie: cookies((await provider.login(base, user)).response) }
}
const withSecret = { authorization: 'Secret 01' }

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  provider = await startProvider()
  adminsFile = await writeAdmins()
  first = await createDataset()
  second = await createDataset()
  const port = await getFreePort()
  base = `http://127.0.0.1:${port}`
  server = await startServer({
    folders: [first.root, second.root],
    database: ':memory:',
    port,
    publicUrl: base,
    plugins: [
      usersPlugin({
        oidc: { issuer: provider.issuer, clientId: 'client', clientSecret: 'secret' },
        adminsFile
      }),
      testPlugin
    ]
  })
  ids = [first, second].map(
    ({ root }) => server.manager.list().find(({ path }) => path === root)!.id
  )
})

afterEach(async () => {
  for (const { root } of [first, second])
    for (const file of files) await rm(join(root, file), { recursive: true, force: true })
})

afterAll(async () => {
  await server.close()
  provider.close()
  await rm(dirname(adminsFile), { recursive: true })
  await first.remove()
  await second.remove()
})

test('nobody sees a dataset without any access file', async () => {
  expect(await see()).toEqual([])
  expect(await see(await login('me@example.org'))).toEqual([])
  expect(await see(await login('admin@example.org'))).toEqual([])
})

test('everybody sees the public datasets, and only those', async () => {
  await write(PUBLIC_FILE)
  expect(await see()).toEqual([0])
  const { service } = createBidsClient(base)
  expect((await service('bids/datasets').find()).data[0]).toMatchObject({
    access: 'public',
    unlisted: true,
    derivatives: ['prep']
  })
  for (const name of ['subjects', 'sessions', 'tasks', 'scans', 'files'] as const) {
    const all = (await server.app.service(`bids/${name}`).find()).data
    const { data } = await service(`bids/${name}`).find()
    expect(new Set(data.map(({ datasetId }) => datasetId))).toEqual(new Set([ids[0]]))
    // Also those that regard all the subjects, unlike for a single one
    expect(data).toHaveLength(all.length / 2)
    for (const { id, datasetId } of all)
      expect((await fetchAs(`bids/${name}/${id}`)).status).toBe(
        datasetId === ids[0] ? 200 : 404
      )
  }
  // None of these files is ever indexed
  const paths = (await server.app.service('bids/files').find()).data
  expect(paths.filter(({ path }: any) => path.includes('access_'))).toEqual([])
  await rm(join(first.root, PUBLIC_FILE))
  expect(await see()).toEqual([])
})

test('listed users see the whole dataset', async () => {
  const me = await login('me@example.org')
  const other = await login('me@other.org')
  await write(ACCESS_USERS_FILE, listUsers(['ME@example.org', 'read-only']))
  expect([await see(me), await see(other), await see()]).toEqual([[0], [], []])
  await write(ACCESS_USERS_FILE, listUsers())
  expect(await see(me)).toEqual([])
})

test.each([
  ['the old format', 'email\nme@example.org\n'],
  ['no headers', 'me@example.org\toidc\tread-only\n'],
  ['no role', 'user\tcredential\nme@example.org\toidc\n'],
  ['a wrong role', listUsers(['me@example.org', 'admin'])],
  ['a domain', listUsers(['@example.org', 'read-only'])],
  ['another credential', 'user\tcredential\trole\nme@example.org\tsecret\tread-only\n']
])('ignores a list with %s', async (_, text) => {
  await write(ACCESS_USERS_FILE, text)
  expect(await see(await login('me@example.org'))).toEqual([])
})

test('some subjects can be seen, if they exist', async () => {
  await write(SUBJECT_FILE, '01,02,99')
  const code = { authorization: 'Secret 01,02,99' }
  const read = async (service: string, headers = {}) =>
    (await (await fetchAs(service, headers)).json()).data as any[]
  const names = (await read('bids/subjects', code)).map(({ name }) => name)
  expect(names).toEqual(['01', '02'])
  expect(await read('bids/subjects')).toEqual([])
  // Not what regards all of them
  const paths = (await read('bids/files?$limit=1000', code)).map(({ path }) => path)
  expect(paths).toContain('sub-02/anat/sub-02_T1w.nii.gz')
  expect(paths).not.toContain('participants.tsv')
})

test('each request combines what it proves', async () => {
  await write(SUBJECT_FILE, '01')
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']), second)
  const me = await login('me@example.org')
  expect(await see(withSecret)).toEqual([0])
  expect(await see(me)).toEqual([1])
  expect(await see({ ...me, ...withSecret })).toEqual([0, 1])
  // The other plugin only shows a subject
  const response = await fetchAs('bids/subjects', { ...me, ...withSecret })
  const { data } = await response.json()
  expect(
    data.map(({ name, datasetId }: any) => `${ids.indexOf(datasetId)}/${name}`).sort()
  ).toEqual(['0/01', '1/01', '1/02'])
})

test('nobody sees a dataset with several or malformed files', async () => {
  const me = await login('me@example.org')
  await write(PUBLIC_FILE)
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
  expect([await see(), await see(me)]).toEqual([[], []])
  const admin = await login('admin@example.org')
  const list = async () =>
    (await (await fetchAs('bids/monitored', admin)).json()).find(
      ({ id }: any) => id === ids[0]
    )
  const monitored = await list()
  expect(monitored).not.toHaveProperty('visibleTo')
  expect(monitored.accessError).toContain('both')

  for (const file of files) await rm(join(first.root, file), { force: true })
  // A folder instead of a file
  await addFile(first.root, `${ACCESS_USERS_FILE}/x`, '')
  expect(await see(me)).toEqual([])
  expect((await list()).accessError).toContain('cannot read')
})

test('only tells about the changes of visible datasets', async () => {
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
  await write(PUBLIC_FILE, '', second)
  const abort = new AbortController()
  const listen = async (headers: Record<string, string>) => {
    const { body } = await fetch(`${base}/api/events`, { headers, signal: abort.signal })
    const received: string[] = []
    ;(async () => {
      for await (const chunk of body!.pipeThrough(new TextDecoderStream()))
        received.push(chunk)
    })().catch(() => {})
    return () => received.join('')
  }
  const me = await listen(await login('me@example.org'))
  const other = await listen({})
  await vi.waitFor(() => expect(other()).toContain('connected'))
  await server.events.publish('indexed', { id: ids[0]!, name: 'secret' })
  await server.events.publish('indexed', { id: ids[1]!, name: 'known' })
  await vi.waitFor(() => {
    expect(me()).toContain('secret')
    expect(me()).toContain('known')
    expect(other()).toContain('known')
  })
  expect(other()).not.toContain('secret')

  // Whoever loses the access is told once, to update the page
  await rm(join(first.root, ACCESS_USERS_FILE))
  await server.events.publish('indexed', { id: ids[0]!, name: 'lost' })
  await server.events.publish('indexed', { id: ids[0]!, name: 'hidden' })
  await server.events.publish('indexed', { id: ids[1]!, name: 'end' })
  await vi.waitFor(() => expect(me()).toContain('end'))
  expect(me()).toContain('lost')
  expect(me()).not.toContain('hidden')
  abort.abort()
})

test('only who can see a dataset can have it checked', async () => {
  const refresh = async (id: unknown, headers: Record<string, string> = {}) =>
    (
      await fetch(`${base}/api/bids/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify({ id })
      })
    ).status
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
  const me = await login('me@example.org')
  expect(await refresh(ids[0], me)).toBe(201)
  expect(await refresh(ids[0], await login('you@example.org'))).toBe(404)
  expect(await refresh(ids[0])).toBe(404)
  expect(await refresh(ids[1], me)).toBe(404)
  expect(await refresh({ $ne: '' }, me)).toBe(400)
  await rm(join(first.root, ACCESS_USERS_FILE))
  await write(SUBJECT_FILE, '01')
  expect(await refresh(ids[0], withSecret)).toBe(201)
  expect(await refresh(ids[0], me)).toBe(404)
})

test('users with that role can only change the derivatives of their dataset', async () => {
  const request = async (
    method: string,
    path: string,
    headers: Record<string, string>,
    body?: object
  ) => {
    const response = await fetch(`${base}/api/bids/${path}`, {
      method,
      headers: { 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body)
    })
    return { status: response.status, text: await response.text() }
  }
  const add = (headers: Record<string, string>, path: string, datasetId: unknown = ids[0]) =>
    request('POST', 'derivatives', headers, { datasetId, path })
  const remove = (headers: Record<string, string>, name: string, id = ids[0]) =>
    request('DELETE', `derivatives/${name}?datasetId=${id}`, headers)
  const getDataset = async (headers: Record<string, string>) =>
    (await fetchAs(`bids/datasets/${ids[0]}`, headers)).json()

  const external = await mkdtemp(join(tmpdir(), 'bids-external-'))
  const glm = join(external, 'glm')
  await addFile(
    glm,
    'dataset_description.json',
    '{"Name": "X", "BIDSVersion": "1.9.0", "DatasetType": "derivative"}'
  )
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-write'], ['reader@example.org', 'read-only']))
  await write(PUBLIC_FILE, '', second)
  const me = await login('me@example.org')
  const other = await login('you@example.org')
  const admin = await login('admin@example.org')

  const reader = await login('reader@example.org')
  expect(await getDataset(me)).toMatchObject({ canEdit: true })
  expect(await getDataset(reader)).not.toHaveProperty('canEdit')
  expect((await add(reader, glm)).status).toBe(403)
  const added = await add(me, glm)
  expect(added.status).toBe(201)
  expect(added.text).not.toContain(external)
  expect((await getDataset(me)).derivatives).toEqual(['glm', 'prep'])
  expect((await remove(me, 'glm')).status).toBe(200)
  expect((await getDataset(me)).derivatives).toEqual(['prep'])
  // Those inside the dataset are part of it, also for administrators
  expect((await remove(me, 'prep')).status).toBe(400)
  expect((await add(me, join(second.root, 'derivatives/prep'))).status).toBe(400)
  for (const name of ['raw', 'nothing'])
    expect((await remove(me, name)).status).toBe(404)

  // Neither the dataset, nor the others
  expect((await request('DELETE', `monitored/${ids[0]}`, me)).status).toBe(403)
  expect((await request('POST', 'monitored', me, { path: glm, datasetId: ids[0] })).status).toBe(403)
  expect((await request('GET', 'monitored', me)).status).toBe(403)
  expect((await add(me, glm, 'all')).status).toBe(404)
  expect((await add(me, glm, { $ne: '' })).status).toBe(400)
  // Everybody sees the second one: only administrators can change it
  expect((await add(me, glm, ids[1])).status).toBe(403)
  expect((await remove(me, 'prep', ids[1])).status).toBe(403)
  expect((await add(admin, glm, ids[1])).status).toBe(201)
  expect((await remove(admin, 'glm', ids[1])).status).toBe(200)
  for (const headers of [other, {}, admin]) {
    expect((await add(headers, glm)).status).toBe(404)
    expect((await remove(headers, 'prep')).status).toBe(404)
  }

  // The other plugin gives no permission
  await rm(join(first.root, ACCESS_USERS_FILE))
  await write(SUBJECT_FILE, '01')
  expect(await getDataset(withSecret)).not.toHaveProperty('canEdit')
  expect((await add(withSecret, glm)).status).toBe(403)
  expect((await remove(withSecret, 'prep')).status).toBe(403)
  await rm(external, { recursive: true })
})

test('datasets that nobody could see cannot be added', async () => {
  const admin = await login('admin@example.org')
  const third = await createDataset()
  const add = async () => {
    const response = await fetch(`${base}/api/bids/monitored`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...admin },
      body: JSON.stringify({ path: third.root })
    })
    return { status: response.status, body: await response.json() }
  }
  const refused = await add()
  expect(refused.status).toBe(400)
  expect(refused.body.message).toContain(ACCESS_USERS_FILE)
  await write(PUBLIC_FILE, '', third)
  await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']), third)
  expect((await add()).body.message).toContain('both')
  await rm(join(third.root, PUBLIC_FILE))
  const added = await add()
  expect(added).toMatchObject({ status: 201, body: { visibleTo: 'Listed users' } })
  await server.manager.remove(added.body.id)
  await third.remove()
})

test('each plugin tells who sends a request', async () => {
  await write(SUBJECT_FILE, '01')
  const { auth, service } = createBidsClient(base)
  const anonymous = {
    isOpen: false,
    logins: ['redirect'],
    subjects: [],
    canManage: false,
    isRefused: false,
    extensions: []
  }
  expect(await auth.status()).toEqual(anonymous)
  auth.setAuthorization('Secret 02')
  await expect(service('bids/scans').find()).rejects.toSatisfy(isUnauthorized)
  expect(await auth.status()).toEqual({ ...anonymous, isRefused: true })
  // It has been forgotten
  expect((await service('bids/scans').find()).total).toBe(0)
  auth.setAuthorization('Secret 01')
  expect(await auth.status()).toMatchObject({
    subjects: [{ name: '01', datasetId: ids[0] }],
    isRefused: false
  })
  expect((await service('bids/subjects').find()).total).toBe(1)
})

describe('other servers', () => {
  const start = (options: Partial<Parameters<typeof startServer>[0]>) =>
    startServer({
      folders: [first.root, second.root],
      database: ':memory:',
      port: 0,
      ...options
    })
  const connect = ({ port }: { port?: number }) =>
    createBidsClient(`http://localhost:${port}`)

  test('without plugins, a local server shows everything', async () => {
    await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
    const local = await start({})
    try {
      const client = connect(local)
      expect(await client.auth.status()).toEqual({
        isOpen: true,
        logins: [],
        subjects: [],
        canManage: true,
        isRefused: false,
        extensions: []
      })
      const { data } = await client.service('bids/datasets').find()
      expect(data).toHaveLength(2)
      expect(data[0]).not.toHaveProperty('access')
    } finally {
      await local.close()
    }
  })

  test('without plugins, a public one must be read-only', async () => {
    const publicUrl = 'https://bids.example.org'
    await expect(start({ publicUrl })).rejects.toThrow('--read-only')
    await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
    const open = await start({ publicUrl, readOnly: true })
    try {
      const client = connect(open)
      expect((await client.auth.status()).canManage).toBe(false)
      const see = async () =>
        (await client.service('bids/datasets').find()).data.map(({ id }) =>
          ids.indexOf(id)
        )
      // The first one needs a plugin: it was not meant to be published
      expect(await see()).toEqual([1])
      const { data } = await client.service('bids/scans').find()
      expect(data.every(({ datasetId }) => datasetId === ids[1])).toBe(true)
      await rm(join(first.root, ACCESS_USERS_FILE))
      expect((await see()).sort()).toEqual([0, 1])
      const dataset = await client.service('bids/datasets').get(ids[0]!)
      expect(dataset).not.toHaveProperty('canEdit')
    } finally {
      await open.close()
    }
  })

  test('without administrators, only local users change the list', async () => {
    const plugins = [testPlugin]
    for (const publicUrl of [undefined, 'https://bids.example.org']) {
      const other = await start({ plugins, publicUrl })
      try {
        const { auth, service } = connect(other)
        expect((await auth.status()).canManage).toBe(publicUrl === undefined)
        // Files count also on a local server, if there are plugins
        expect((await service('bids/datasets').find()).total).toBe(0)
      } finally {
        await other.close()
      }
    }
  })

  test('a dataset for a plugin that is not active is hidden', async () => {
    await write(PUBLIC_FILE)
    await write('access_users.tsv.bak', '', first)
    const other = await start({ plugins: [testPlugin] })
    try {
      const { service } = connect(other)
      expect((await service('bids/datasets').find()).total).toBe(1)
      await write(ACCESS_USERS_FILE, listUsers(['me@example.org', 'read-only']))
      expect((await service('bids/datasets').find()).total).toBe(0)
    } finally {
      await other.close()
      await rm(join(first.root, 'access_users.tsv.bak'))
    }
  })

  test('two plugins cannot use the same file', async () => {
    await expect(start({ plugins: [testPlugin, testPlugin] })).rejects.toThrow(
      'the same file'
    )
  })
})
