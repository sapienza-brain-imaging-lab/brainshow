import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createBidsClient } from '../src/client/api/client'
import {
  type CreateExtension,
  type ExtendedDataset,
  type ServerOptions,
  startServer
} from '../src/server'
import type { File } from '../src/shared'
import { createDataset } from './fixture'
import testPlugin, { PUBLIC_FILE, SUBJECT_FILE } from './plugin'

const extension: CreateExtension = ({ getDataset, findFiles }) => ({
  name: 'test',
  codeFiles: ['notes.json'],
  services: {
    items: {
      get: (id: string, params: object) => getDataset(id, params),
      create: async ({ id }: { id: string }, params: object) =>
        getDataset(id, params),
      patch: async () => ({})
    },
    notes: {
      get: (id: string, params: object) => findFiles(id, 'notes.json', params)
    }
  }
})
type Items = {
  get(id: string): Promise<ExtendedDataset>
  create(data: { id: string }): Promise<ExtendedDataset>
}

let dataset: Awaited<ReturnType<typeof createDataset>>

const start = (options: Partial<ServerOptions> = {}) =>
  startServer({
    folders: [dataset.root],
    database: ':memory:',
    port: 0,
    extensions: [extension],
    ...options
  })

/** Starts a server, and closes it after the test */
async function withServer(
  options: Partial<ServerOptions>,
  run: (base: string, id: string) => Promise<void>
) {
  const server = await start(options)
  try {
    await run(`http://localhost:${server.port}`, server.manager.list()[0]!.id)
  } finally {
    await server.close()
  }
}

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  dataset = await createDataset()
})
afterAll(() => dataset.remove())

test('an extension adds services that know the datasets', () =>
  withServer({}, async (base, id) => {
    const items = createBidsClient(base).extension<Items>('test/items')
    const expected = {
      id,
      name: 'Test dataset',
      folder: dataset.root,
      canEdit: true
    }
    expect(await items.get(id)).toEqual(expected)
    expect(await items.create({ id })).toEqual(expected)
    await expect(items.get('other')).rejects.toMatchObject({ code: 404 })
  }))

test('it can find its files in the "code" folder', async () => {
  const code = join(dataset.root, 'code')
  await mkdir(join(code, 'other'), { recursive: true })
  for (const name of [
    'one.notes.json',
    'not-valid.notes.json',
    'other/two.notes.json',
    'script.json'
  ])
    await writeFile(join(code, name), '{}')
  await withServer({}, async (base, id) => {
    const files = createBidsClient(base).service('bids/files')
    const notes = createBidsClient(base).extension<{
      get(id: string): Promise<File[]>
    }>('test/notes')
    const getPaths = async () =>
      (await notes.get(id)).map(({ path }) => path)
    expect(await getPaths()).toEqual(['code/one.notes.json'])
    // Nobody else can see them
    const { data } = await files.find({ query: { $limit: 1000 } })
    expect(data.length).toBeGreaterThan(0)
    expect(data.filter(({ path }) => path.startsWith('code/'))).toEqual([])
    const [file] = await notes.get(id)
    await expect(files.get(file!.id)).rejects.toMatchObject({ code: 404 })
    // Also those that are added later
    await writeFile(join(code, 'three.notes.json'), '{}')
    await vi.waitFor(
      async () =>
        expect(await getPaths()).toEqual([
          'code/one.notes.json',
          'code/three.notes.json'
        ]),
      { timeout: 5000, interval: 100 }
    )
    await expect(notes.get('other')).rejects.toMatchObject({ code: 404 })
  })
  await rm(code, { recursive: true })
})

test('its requests have the same protections', () =>
  withServer({}, async (base, id) => {
    const url = `${base}/api/test/items`
    const send = (method: string, headers: Record<string, string>) =>
      fetch(url, { method, headers, body: JSON.stringify({ id }) })
    const json = { 'content-type': 'application/json' }
    expect((await send('POST', json)).ok).toBe(true)
    expect((await send('POST', { 'content-type': 'text/plain' })).status).toBe(415)
    expect(
      (await send('POST', { ...json, origin: 'https://example.org' })).status
    ).toBe(403)
    expect((await send('PATCH', json)).status).toBe(405)
  }))

test('a read-only server has no editable datasets', () =>
  withServer({ readOnly: true }, async (base, id) => {
    const items = createBidsClient(base).extension<Items>('test/items')
    expect((await items.get(id)).canEdit).toBe(false)
  }))

test('permissions are those of the dataset', async () => {
  const plugins = [testPlugin]
  const get = async (base: string, id: string, authorization = '') =>
    (await fetch(`${base}/api/test/items/${id}`, { headers: { authorization } }))
      .status

  await writeFile(join(dataset.root, SUBJECT_FILE), '01')
  await withServer({ plugins }, async (base, id) => {
    expect(await get(base, id)).toBe(404)
    // It can see the dataset, but not all its subjects
    const client = createBidsClient(base)
    client.auth.setAuthorization('Secret 01')
    expect((await client.service('bids/datasets').find()).data).toHaveLength(1)
    expect(await get(base, id, 'Secret 01')).toBe(404)
  })
  await rm(join(dataset.root, SUBJECT_FILE))
  await writeFile(join(dataset.root, PUBLIC_FILE), '')
  // On a local one, all the users can change the datasets
  const publicUrl = 'http://localhost'
  await withServer({ plugins, publicUrl }, async (base, id) => {
    const items = createBidsClient(base).extension<Items>('test/items')
    expect((await items.get(id)).canEdit).toBe(false)
  })
  await rm(join(dataset.root, PUBLIC_FILE))
})

test('names cannot be those of the server, or be repeated', async () => {
  const named = (name: string) => () => ({ name, services: {} })
  for (const names of [['bids'], ['events'], ['a/b'], ['a', 'a']])
    await expect(start({ extensions: names.map(named) })).rejects.toThrow(
      /Invalid name/
    )
})

/** Each preprocessed T1w is a result, to which it belongs */
const results: CreateExtension = () => ({
  name: 'results',
  results: {
    find: (files) =>
      files
        .filter(({ path }) => path.endsWith('_desc-preproc_T1w.nii.gz'))
        .map((file) => ({
          file,
          files: { main: file, other: undefined },
          images: [file]
        })),
    read: async (paths) => ({ names: Object.keys(paths) })
  },
  getProject: (derivative, files) =>
    derivative === 'prep' && files.length > 0 ? 'study' : undefined
})

test('it recognizes the results to which images belong', () =>
  withServer({ extensions: [results] }, async (base, datasetId) => {
    const client = createBidsClient(base)
    const { data } = await client.service('bids/results').find()
    expect(data).toHaveLength(2)
    const { id, path, files } = data[0]!
    expect(files).toEqual({ main: expect.any(String) })
    expect((await client.service('bids/results').get(id)).contents).toEqual({
      names: ['main']
    })
    const scans = await client
      .service('bids/scans')
      .find({ query: { resultType: 'results', resultId: id } })
    expect(scans.data.map(({ path }) => path)).toEqual([path])
    const { derivative } = await client.service('bids/datasets').get(datasetId)
    expect(derivative!.prep!.project).toBe('study')
    expect(derivative!.raw!.project).toBeUndefined()
    expect((await client.auth.status()).extensions).toEqual(['results'])
  }))

test('without extensions, no image belongs to a result', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'bids-cache-'))
  const database = join(folder, 'index.sqlite')
  const count = async (extensions: CreateExtension[]) => {
    let total = 0
    await withServer({ extensions, database }, async (base) => {
      const client = createBidsClient(base)
      const { data } = await client.service('bids/scans').find()
      total = (await client.service('bids/results').find()).total
      expect(data.filter(({ resultId }) => resultId)).toHaveLength(total)
    })
    return total
  }
  expect(await count([results])).toBe(2)
  // Also when an extension is removed from the same index
  expect(await count([])).toBe(0)
  await rm(folder, { recursive: true })
})

test('results are only shown to who can see their subject', async () => {
  const file = join(dataset.root, SUBJECT_FILE)
  for (const [subject, total] of [
    ['01', 2],
    ['02', 0]
  ] as const) {
    await writeFile(file, subject)
    await withServer(
      { plugins: [testPlugin], extensions: [results] },
      async (base) => {
        const client = createBidsClient(base)
        client.auth.setAuthorization(`Secret ${subject}`)
        const found = await client.service('bids/results').find()
        expect(found.total).toBe(total)
      }
    )
  }
  await rm(file)
})
