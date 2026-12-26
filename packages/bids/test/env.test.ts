import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { readEnv, requireEnv } from '../src/server/env'

let folder: string
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bids-env-'))
  await writeFile(join(folder, 'secret'), 'from file\n')
  await writeFile(join(folder, 'empty'), '\n')
})
afterAll(() => rm(folder, { recursive: true, force: true }))

test('reads variables directly or from a file', () => {
  expect(readEnv('X', { X: 'value' })).toBe('value')
  expect(readEnv('X', { X_FILE: join(folder, 'secret') })).toBe('from file')
  expect(readEnv('X', {})).toBeUndefined()
})

test('rejects ambiguous or missing values', () => {
  const secret = join(folder, 'secret')
  expect(() => readEnv('X', { X: 'a', X_FILE: secret })).toThrow('not both')
  expect(() => readEnv('X', { X_FILE: join(folder, 'none') })).toThrow(
    'Cannot read X_FILE'
  )
  expect(() => readEnv('X', { X_FILE: join(folder, 'empty') })).toThrow('empty')
  expect(() => requireEnv('X', {})).toThrow('Missing environment variable X')
})
