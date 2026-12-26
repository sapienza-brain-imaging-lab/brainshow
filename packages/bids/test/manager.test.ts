import {
  mkdtemp,
  realpath,
  rename,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import Watcher from 'watcher'
import { createBidsClient } from '../src/client/api/client'
import { type ServerOptions, startServer } from '../src/server'
import { addFile, createDataset } from './fixture'

let first: Awaited<ReturnType<typeof createDataset>>
let second: Awaited<ReturnType<typeof createDataset>>
let folder: string
let server: Awaited<ReturnType<typeof startServer>>
let base: string

async function start(options: Partial<ServerOptions> = {}) {
  server = await startServer({
    folders: [first.root],
    database: join(folder, 'index.sqlite'),
    port: 0,
    ...options
  })
  base = `http://localhost:${server.port}`
}

beforeEach(async () => {
  for (const level of ['info', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  first = await createDataset()
  second = await createDataset()
  folder = await mkdtemp(join(tmpdir(), 'bids-manager-'))
  await start()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await server.close()
  await Promise.all([first.remove(), second.remove()])
  await rm(folder, { recursive: true, force: true })
})

const monitored = () => createBidsClient(base).monitored
const paths = async () =>
  (await monitored().list()).map(({ path }) => path).sort()
const count = async (
  service: 'bids/datasets' | 'bids/scans' | 'bids/files' | 'bids/subjects'
) => (await createBidsClient(base).service(service).find()).total

test('finds changes on request, when they are not notified', async () => {
  await server.close()
  // As in a network folder
  vi.spyOn(Watcher.prototype, 'emit').mockReturnValue(false)
  await start()
  const { refresh, service } = createBidsClient(base)
  const { id } = (await service('bids/datasets').find()).data[0]!
  const files = await count('bids/files')
  await addFile(first.root, 'sub-03/anat/sub-03_T1w.nii.gz', 'T1')
  await new Promise((resolve) => setTimeout(resolve, 1000))
  expect(await count('bids/files')).toBe(files)
  // Those that arrive together do not add up
  await Promise.all(Array.from({ length: 5 }, () => refresh(id)))
  expect(await count('bids/files')).toBe(files + 1)
  expect(await count('bids/subjects')).toBe(3)

  // The index is kept if the dataset cannot be read, and works again later
  const description = join(first.root, 'dataset_description.json')
  await rename(description, `${description}-away`)
  const error = await refresh(id).catch((error) => error)
  expect(error.code).toBe(503)
  expect(error.message).not.toContain(first.root)
  expect(await count('bids/files')).toBe(files + 1)
  await rename(`${description}-away`, description)
  await rm(join(first.root, 'sub-03'), { recursive: true })
  await refresh(id)
  expect(await count('bids/files')).toBe(files)
})

test('adds and removes datasets while running', async () => {
  const scans = await count('bids/scans')
  const added = await monitored().add(` ${second.root}/ `)
  expect(added).toMatchObject({ path: second.root, configured: false })
  expect(await paths()).toEqual([first.root, second.root].sort())
  expect(await count('bids/datasets')).toBe(2)
  expect(await count('bids/scans')).toBe(2 * scans)

  await monitored().remove(added.id)
  expect(await paths()).toEqual([first.root])
  expect(await count('bids/datasets')).toBe(1)
  expect(await count('bids/scans')).toBe(scans)
  await expect(monitored().remove(added.id)).rejects.toThrow('No dataset')
})

test('remembers the added datasets, and only those', async () => {
  const added = await monitored().add(second.root)
  const [configured] = (await monitored().list()).filter(
    (dataset) => dataset.configured
  )
  await monitored().remove(configured!.id)
  await server.close()
  await start()
  // The first one is among the options
  expect(await paths()).toEqual([first.root, second.root].sort())

  await monitored().remove(added.id)
  await server.close()
  await start()
  expect(await paths()).toEqual([first.root])
})

test('starts even if an added dataset is not available', async () => {
  const { id } = await monitored().add(second.root)
  await server.close()
  const description = join(second.root, 'dataset_description.json')
  await rename(description, `${description}-away`)
  try {
    await start()
    const dataset = (await monitored().list()).find((item) => item.id === id)
    expect(dataset?.error).toContain('dataset_description.json')
    expect(await count('bids/datasets')).toBe(1)
  } finally {
    await rename(`${description}-away`, description)
  }
  expect((await monitored().add(second.root)).error).toBeUndefined()
  expect(await count('bids/datasets')).toBe(2)
})

describe('datasets whose folder does not exist any more', () => {
  const other = () => `${second.root}-moved`
  afterEach(() => rm(other(), { recursive: true, force: true }))

  const isForgotten = async () => {
    expect(await count('bids/datasets')).toBe(1)
    for (const table of ['monitored', 'linked'])
      expect(await server.manager.db(table)).toEqual([])
  }
  const addWithDerivative = async () => {
    const { id } = await monitored().add(second.root)
    const glm = join(folder, 'glm')
    await addFile(
      glm,
      'dataset_description.json',
      '{"Name": "GLM", "BIDSVersion": "1.9.0", "DatasetType": "derivative"}'
    )
    await monitored().add(glm, id)
    return { id, glm }
  }

  test('are forgotten by themselves, with their derivatives', async () => {
    await addWithDerivative()
    await rename(second.root, other())
    await vi.waitFor(isForgotten, { timeout: 8000, interval: 200 })
    expect(await paths()).toEqual([first.root])
    // Even if it comes back
    await rename(other(), second.root)
    await server.close()
    await start()
    expect(await paths()).toEqual([first.root])
  }, 15_000)

  test('are forgotten on request, and on start', async () => {
    const { id } = await addWithDerivative()
    await rename(second.root, other())
    const error = await createBidsClient(base).refresh(id).catch((e) => e)
    expect(error.code).toBe(404)
    await isForgotten()

    await rename(other(), second.root)
    await addWithDerivative()
    await server.close()
    await rename(second.root, other())
    await start()
    await isForgotten()
  })

  test('are only the derivatives, if their dataset is there', async () => {
    const { glm } = await addWithDerivative()
    await rm(glm, { recursive: true })
    const list = await monitored().list()
    expect(list).toHaveLength(2)
    expect(JSON.stringify(list)).not.toContain(glm)
    expect(await server.manager.db('linked')).toEqual([])
  })
})

test('starts without any dataset', async () => {
  await server.close()
  await start({ folders: [] })
  expect(await paths()).toEqual([])
  await monitored().add(first.root)
  expect(await count('bids/datasets')).toBe(1)
})

test('rejects unsuitable folders', async () => {
  const add = (path: string) => monitored().add(path)
  await expect(add('relative/path')).rejects.toThrow('full path')
  await expect(add(join(folder, 'missing'))).rejects.toThrow('does not exist')
  await expect(add(folder)).rejects.toThrow('not a BIDS dataset')
  await expect(add(first.root)).rejects.toThrow('already')
  const link = join(folder, 'link')
  await symlink(first.root, link)
  await expect(add(link)).rejects.toThrow('already')
  // Only one of two simultaneous requests can succeed
  const results = await Promise.allSettled([add(second.root), add(second.root)])
  expect(results.map(({ status }) => status).sort()).toEqual([
    'fulfilled',
    'rejected'
  ])
})

test('tells the clients', async () => {
  const controller = new AbortController()
  const { body } = await fetch(`${base}/api/events`, {
    signal: controller.signal
  })
  const reader = body!.pipeThrough(new TextDecoderStream()).getReader()
  await reader.read()
  const { id } = await monitored().add(second.root)
  expect((await reader.read()).value).toContain('"event":"indexed"')
  await monitored().remove(id)
  expect((await reader.read()).value).toContain('"event":"removed"')
  controller.abort()
})

test('ignores changes in removed datasets', async () => {
  const { id } = await monitored().add(second.root)
  await monitored().remove(id)
  await writeFile(join(second.root, 'README'), 'changed')
  await new Promise((resolve) => setTimeout(resolve, 800))
  expect(await count('bids/datasets')).toBe(1)
})

test('does not let other websites change the datasets', async () => {
  const url = `${base}/api/bids/monitored`
  const post = async (headers: Record<string, string>) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ path: second.root })
    })
    return response.status
  }
  expect(await post({ origin: 'https://evil.example' })).toBe(403)
  expect(await post({ 'sec-fetch-site': 'cross-site' })).toBe(403)
  expect(await post({ 'sec-fetch-site': 'same-site' })).toBe(403)
  expect(await post({ 'content-type': 'text/plain' })).toBe(415)
  const { id } = server.manager.list()[0]!
  const removal = await fetch(`${url}/${id}`, {
    method: 'DELETE',
    headers: { origin: 'https://evil.example' }
  })
  expect(removal.status).toBe(403)
  expect(await paths()).toEqual([first.root])
  expect(await post({ 'sec-fetch-site': 'same-origin' })).toBe(201)
})

test('can be read-only', async () => {
  await server.close()
  await start({ readOnly: true })
  const { auth, monitored } = createBidsClient(base)
  expect((await auth.status()).canManage).toBe(false)
  await expect(monitored.list()).rejects.toThrow('not allowed')
  await expect(monitored.add(second.root)).rejects.toThrow('not allowed')
})

describe('derivatives', () => {
  const prep = () => join(first.root, 'derivatives/prep')
  const description = (type?: string) =>
    JSON.stringify({ Name: 'Other', BIDSVersion: '1.9.0', DatasetType: type })
  const root = async () => (await monitored().list())[0]!
  const folders = async () =>
    (await root()).derivatives.map(({ path }) => path)
  const countDerived = async () =>
    (
      await createBidsClient(base)
        .service('bids/files')
        .find({ query: { derivative: 'prep' } })
    ).total

  test('are listed with their root', async () => {
    expect(await root()).toMatchObject({
      path: first.root,
      derivatives: [{ name: 'Prep', path: prep() }]
    })
    const added = await monitored().add(second.root)
    expect(added.derivatives).toHaveLength(1)
    expect(await monitored().list()).toHaveLength(2)
  })

  test('are part of their root, and cannot be removed', async () => {
    const { id, derivatives } = await root()
    expect(derivatives[0]).not.toHaveProperty('external')
    for (const removal of [
      monitored().remove(derivatives[0]!.id),
      createBidsClient(base).derivatives.remove(id, 'prep')
    ])
      await expect(removal).rejects.toThrow('cannot be removed')
    await expect(monitored().add(prep())).rejects.toThrow('already a part')
    expect(await folders()).toEqual([prep()])

    await monitored().remove(id)
    expect(await count('bids/files')).toBe(0)
    await expect(monitored().add(prep())).rejects.toThrow('add that dataset')
    const added = await monitored().add(first.root)
    expect(added.derivatives).toEqual(derivatives)
    expect(await countDerived()).toBeGreaterThan(0)
  })

  test('are refused without a monitored root', async () => {
    const add = (path: string) => monitored().add(path)
    await expect(add(join(second.root, 'derivatives/prep'))).rejects.toThrow(
      second.root
    )
    // Even if their description does not tell that they are derivatives
    await addFile(
      second.root,
      'derivatives/old/dataset_description.json',
      description()
    )
    await expect(add(join(second.root, 'derivatives/old'))).rejects.toThrow(
      second.root
    )
    await addFile(
      folder,
      'alone/dataset_description.json',
      description('derivative')
    )
    await expect(add(join(folder, 'alone'))).rejects.toThrow('not inside')
    await addFile(first.root, 'derivatives/notes/readme.txt', 'text')
    await expect(add(join(first.root, 'derivatives/notes'))).rejects.toThrow(
      'not a BIDS dataset'
    )
    expect(await monitored().list()).toHaveLength(1)
  })

  test('are found when they appear later', async () => {
    await addFile(
      first.root,
      'derivatives/later/dataset_description.json',
      description('derivative')
    )
    await vi.waitFor(
      async () =>
        expect(await folders()).toEqual([
          join(first.root, 'derivatives/later'),
          prep()
        ]),
      { timeout: 5000 }
    )
  })
})

describe('derivatives in other folders', () => {
  const boldmap = 'sub-01/func/sub-01_task-rest_stat-t_boldmap'
  let results: string
  let glm: string
  let rootId: string

  beforeEach(async () => {
    results = await realpath(await mkdtemp(join(tmpdir(), 'bids-results-')))
    glm = join(results, 'glm')
    await writeDescription(glm)
    await addFile(glm, `${boldmap}.nii.gz`, 'external')
    await addFile(glm, `${boldmap}.json`, '{"Distribution": "T"}')
    rootId = (await monitored().list())[0]!.id
  })
  afterEach(() => rm(results, { recursive: true, force: true }))

  const writeDescription = (folder: string, DatasetType = 'derivative') =>
    addFile(
      folder,
      'dataset_description.json',
      JSON.stringify({ Name: 'GLM', BIDSVersion: '1.9.0', DatasetType })
    )
  const derivatives = async () => (await monitored().list())[0]!.derivatives
  const getScans = async () =>
    (
      await createBidsClient(base)
        .service('bids/scans')
        .find({ query: { derivative: 'glm' } })
    ).data

  test('are like those of the dataset', async () => {
    const { service } = createBidsClient(base)
    const added = await monitored().add(glm, rootId)
    expect(added).toMatchObject({ id: rootId, path: first.root })
    expect(await derivatives()).toContainEqual({
      id: expect.any(String),
      name: 'GLM',
      path: glm,
      external: true
    })
    expect(await count('bids/datasets')).toBe(1)
    expect(await count('bids/subjects')).toBe(2)

    const [scan] = await getScans()
    expect(scan!.path).toBe(`derivatives/glm/${boldmap}.nii.gz`)
    const details = await service('bids/scans').get(scan!.id)
    expect(details.info).toMatchObject({ Distribution: 'T' })
    // In the folder of the raw dataset
    expect(details.sidecarIds).toHaveLength(1)
    const file = await fetch(`${base}/api/bids/files/${scan!.fileId}`)
    expect(await file.text()).toBe('external')
    // Not only for administrators: folders must not be there
    const dataset = await service('bids/datasets').get(rootId)
    expect(dataset.derivatives).toEqual(['glm', 'prep'])
    expect(JSON.stringify(dataset)).not.toContain(results)
  })

  test('are watched, and remembered', async () => {
    await monitored().add(glm, rootId)
    await addFile(glm, 'sub-02/func/sub-02_task-rest_boldmap.nii.gz', 'new')
    await vi.waitFor(async () => expect(await getScans()).toHaveLength(2), {
      timeout: 5000
    })
    await server.close()
    await start()
    expect(await getScans()).toHaveLength(2)
    await addFile(glm, 'sub-02/func/sub-02_task-rest_mask.nii.gz', 'new')
    await vi.waitFor(async () => expect(await getScans()).toHaveLength(3), {
      timeout: 5000
    })
  })

  test('can be removed, also together with their root', async () => {
    const files = await count('bids/files')
    await monitored().add(glm, rootId)
    const { id } = (await derivatives()).find(({ path }) => path === glm)!
    expect(await monitored().remove(id)).toEqual({ id, path: glm })
    expect(await count('bids/files')).toBe(files)
    await monitored().add(glm, rootId)
    await monitored().remove(rootId)
    await monitored().add(first.root)
    expect((await derivatives()).map(({ name }) => name)).toEqual(['Prep'])
    expect(await count('bids/files')).toBe(files)
  })

  test('do not stop the others if they are not available', async () => {
    const files = await count('bids/files')
    await monitored().add(glm, rootId)
    await server.close()
    const description = join(glm, 'dataset_description.json')
    await rename(description, `${description}-away`)
    await start()
    expect(await count('bids/files')).toBe(files)
    const missing = (await derivatives()).find(({ path }) => path === glm)!
    expect(missing.error).toContain('dataset_description.json')
    await rename(`${description}-away`, description)
    await createBidsClient(base).refresh(rootId)
    expect(await getScans()).toHaveLength(1)
    expect((await derivatives()).every(({ error }) => !error)).toBe(true)
  })

  test('must be derivatives, with a new name, of a monitored dataset', async () => {
    const { add } = monitored()
    await expect(add(glm)).rejects.toThrow('specify which one')
    await expect(add(glm, 'nothing')).rejects.toThrow('not available')
    await expect(add(second.root, rootId)).rejects.toThrow('not a derivative')
    for (const name of ['prep', 'raw', 'my glm']) {
      await writeDescription(join(results, name))
      await expect(add(join(results, name), rootId)).rejects.toThrow(
        name === 'prep' ? 'already has' : 'can only contain'
      )
    }
    await add(glm, rootId)
    await expect(add(glm, rootId)).rejects.toThrow('already being monitored')
  })

  test('cannot belong to another dataset', async () => {
    const { add } = monitored()
    const inner = join(second.root, 'derivatives/inner')
    await writeDescription(inner)
    // Whether or not that dataset is monitored
    await expect(add(inner, rootId)).rejects.toThrow('is a derivative of')
    const { id } = await add(second.root)
    await expect(add(inner, rootId)).rejects.toThrow('is a derivative of')
    await add(glm, rootId)
    await expect(add(glm, id)).rejects.toThrow('remove it first')
    // Next to the raw dataset, rather than inside
    const outer = join(results, 'derivatives/outer')
    await writeDescription(outer)
    await add(outer, rootId)
    expect((await derivatives()).map(({ path }) => path)).toContain(outer)
  })

  test('are only read inside their folder', async () => {
    await writeFile(join(results, 'secret.nii.gz'), 'secret')
    await monitored().add(glm, rootId)
    const [scan] = await getScans()
    await rm(join(glm, `${boldmap}.nii.gz`))
    await symlink(
      join(results, 'secret.nii.gz'),
      join(glm, `${boldmap}.nii.gz`)
    )
    const file = await fetch(`${base}/api/bids/files/${scan!.fileId}`)
    expect(file.status).toBe(404)
  })
})
