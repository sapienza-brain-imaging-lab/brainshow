import { afterEach, expect, test, vi } from 'vitest'
import {
  type BrainImage,
  createBrainshowClient,
  ImageDataType,
  type ImageOpener
} from '../src'

vi.stubGlobal('window', globalThis)

const openImage: ImageOpener = (file) => {
  if (file.extension !== 'progress') return
  return async (_options, { loadFile }) => {
    await loadFile(file.url)
    return { dataType: ImageDataType.UINT8, numFrames: 1, surface: {} }
  }
}
const client = createBrainshowClient({
  plugins: [{ name: 'test', openImage }]
})

let send: ReadableStreamDefaultController<Uint8Array>
const open = (name: string, headers: Record<string, string>) => {
  const body = new ReadableStream({
    start(controller) {
      send = controller
    }
  })
  vi.stubGlobal('fetch', async () => {
    const filename = `attachment; filename="${name}"`
    return new Response(body, {
      headers: { 'content-disposition': filename, ...headers }
    })
  })
  return client.openImage({ name, url: name })
}
const originalFetch = globalThis.fetch
afterEach(() => vi.stubGlobal('fetch', originalFetch))

const receives = (image: BrainImage, received: number, total?: number) =>
  vi.waitFor(() =>
    expect(client.getProgress([image])).toEqual({
      phase: 'downloading',
      received,
      total
    })
  )

test('the size of compressed files is given by a header', async () => {
  const image = open('a.progress', {
    'content-encoding': 'gzip',
    'content-length': '10',
    'x-uncompressed-size': '100'
  })
  expect(client.getProgress([image]).phase).toBe('waiting')
  const loading = image.load()
  await receives(image, 0, 100)
  send.enqueue(new Uint8Array(40))
  await receives(image, 40, 100)
  send.enqueue(new Uint8Array(60))
  send.close()
  await loading
  expect(client.getProgress([image])).toEqual({
    phase: 'done',
    received: 100,
    total: 100
  })
})

test('without it, only what is received is known', async () => {
  const image = open('b.progress', {
    'content-encoding': 'gzip',
    'content-length': '10'
  })
  const loading = image.load()
  send.enqueue(new Uint8Array(40))
  await receives(image, 40)
  send.close()
  await loading
})

test('a size that is too small is ignored', async () => {
  const image = open('c.progress', { 'content-length': '10' })
  const loading = image.load()
  await receives(image, 0, 10)
  send.enqueue(new Uint8Array(40))
  await receives(image, 40)
  send.close()
  await loading
})

test('a failed download is an error', async () => {
  const image = open('d.progress', { 'content-length': '10' })
  const loading = image.load()
  await receives(image, 0, 10)
  send.error(new Error('interrupted'))
  await expect(loading).rejects.toThrow('interrupted')
  expect(client.getProgress([image]).phase).toBe('error')
})

test('clients have their own server, headers and files', async () => {
  const requests: [string, unknown][] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push([url, { ...(init.headers as object) }])
    return new Response('a', {
      headers: { 'content-disposition': 'filename="e.progress"' }
    })
  })
  const headers: Record<string, string> = { code: 'first' }
  const create = (baseUrl: string) =>
    createBrainshowClient({
      baseUrl,
      headers,
      plugins: [{ name: 'test', openImage }]
    })
  const open = (client: ReturnType<typeof create>) =>
    client.openImage({ name: 'e.progress', url: '/e.progress' })
  const [first, second] = [open(create('/1')), open(create('/2'))]
  await first.load()
  expect(second.loaded).toBe(false)
  headers.code = 'second'
  await second.load()
  expect(requests).toEqual([
    ['/1/e.progress', { code: 'first' }],
    ['/2/e.progress', { code: 'second' }]
  ])
})
