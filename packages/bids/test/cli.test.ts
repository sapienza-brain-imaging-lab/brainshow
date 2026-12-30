import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { parseInterfaces, runCli } from '../src/server/cli'
import { createDataset } from './fixture'

const argv = process.argv
let folder: string
let exit: ReturnType<typeof vi.spyOn>
let messages: string[]

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bids-cli-'))
  messages = []
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    vi.spyOn(console, level).mockImplementation((...args) => {
      messages.push(args.join(' '))
    })
  exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never)
})

afterEach(async () => {
  process.argv = argv
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await rm(folder, { recursive: true, force: true })
})

async function run(...args: string[]) {
  process.argv = ['node', 'brainshow-bids', ...args]
  await runCli()
  return messages.join('\n')
}

/** Like Ctrl+C */
async function stop() {
  process.emit('SIGINT')
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0))
}

test('reads the position of the database from the environment', async () => {
  const dataset = await createDataset()
  const fromEnv = join(folder, 'data/env.sqlite')
  vi.stubEnv('BIDS_DATABASE', fromEnv)
  expect(await run('--port', '0', dataset.root)).toContain('Listening')
  expect((await stat(fromEnv)).size).toBeGreaterThan(0)
  await stop()

  exit.mockClear()
  const fromOption = join(folder, 'option.sqlite')
  await rm(fromEnv)
  await run('--port', '0', '--db', fromOption, dataset.root)
  expect((await stat(fromOption)).size).toBeGreaterThan(0)
  await expect(stat(fromEnv)).rejects.toThrow('ENOENT')
  await stop()
  await dataset.remove()
})

test('starts the given plugins', async () => {
  vi.stubEnv('BIDS_DATABASE', ':memory:')
  const plugin = join(import.meta.dirname, 'plugin.ts')
  expect(await run('--port', '0', '--plugin', plugin)).toContain('plugins: test')
  await stop()
  exit.mockClear()
  expect(await run('--plugin', 'codes')).toContain('Unknown plugin: codes')
  expect(exit).toHaveBeenCalledWith(1)
  await writeFile(join(folder, 'empty.js'), '')
  expect(await run('--plugin', join(folder, 'empty.js'))).toContain(
    'is not a plugin'
  )
})

test('starts the given extensions', async () => {
  vi.stubEnv('BIDS_DATABASE', ':memory:')
  const files = ['one', 'two'].map((name) => join(folder, `${name}.mjs`))
  for (const [index, file] of files.entries())
    await writeFile(file, `export default () => ({ name: 'test${index}' })`)
  const options = files.flatMap((file) => ['--extension', file])
  const [, port] = /127\.0\.0\.1:(\d+)/.exec(
    await run('--port', '0', ...options)
  )!
  const response = await fetch(`http://localhost:${port}/auth/status`)
  expect(await response.json()).toMatchObject({ extensions: ['test0', 'test1'] })
  await stop()
  await writeFile(join(folder, 'empty.js'), '')
  expect(await run('--extension', join(folder, 'empty.js'))).toContain(
    'is not an extension'
  )
})

test('the login with a provider needs a complete configuration', async () => {
  vi.stubEnv('BIDS_OIDC_CLIENT_ID', 'client')
  expect(await run('--plugin', 'users')).toContain(
    'Missing environment variable BIDS_OIDC_ISSUER'
  )
})

test('reads one or more interfaces', () => {
  expect(parseInterfaces(['a/dist'])).toBe(resolve('a/dist'))
  expect(parseInterfaces(['one=a', 'two=b'])).toEqual({
    one: resolve('a'),
    two: resolve('b')
  })
  expect(() => parseInterfaces(['a', 'two=b'])).toThrow('name')
  expect(() => parseInterfaces(['one=a', 'one=b'])).toThrow('same name')
})

test('listens on a socket that only its owner can use', async () => {
  vi.stubEnv('BIDS_DATABASE', ':memory:')
  const socket = join(folder, 'server.sock')
  // The address is ignored
  const output = await run('--host', '0.0.0.0', '--socket', socket)
  expect(output).toContain(`Listening on ${socket}, only for local users`)
  expect((await stat(socket)).mode & 0o777).toBe(0o600)
  const getStatus = (host: string) =>
    new Promise((resolve, reject) =>
      request(
        { socketPath: socket, path: '/auth/status', headers: { host } },
        (response) => {
          response.resume()
          resolve(response.statusCode)
        }
      )
        .on('error', reject)
        .end()
    )
  expect(await getStatus('localhost:4030')).toBe(200)
  expect(await getStatus('example.org')).toBe(421)
  await stop()
  await expect(stat(socket)).rejects.toThrow('ENOENT')
})

test('tells the interfaces which app shows the images', async () => {
  vi.stubEnv('BIDS_DATABASE', ':memory:')
  const output = await run('--port', '0', '--viewer', '../brainshow/')
  const port = /127\.0\.0\.1:(\d+)/.exec(output)?.[1]
  const response = await fetch(`http://127.0.0.1:${port}/auth/status`)
  expect(await response.json()).toMatchObject({ viewerUrl: '../brainshow/' })
  await stop()
})
