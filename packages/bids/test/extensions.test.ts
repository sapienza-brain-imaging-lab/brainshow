import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { createBidsClient } from '../src/client/api/client'
import {
  type CreateExtension,
  type ExtendedDataset,
  type ServerOptions,
  startServer
} from '../src/server'
import { createDataset } from './fixture'
import testPlugin, { PUBLIC_FILE, SUBJECT_FILE } from './plugin'

const extension: CreateExtension = ({ getDataset }) => ({
  name: 'test',
  services: {
    items: {
      get: (id: string, params: object) => getDataset(id, params),
      create: async ({ id }: { id: string }, params: object) =>
        getDataset(id, params),
      patch: async () => ({})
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
