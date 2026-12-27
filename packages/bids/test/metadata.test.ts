import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import {
  readSessionMetadata,
  readSubjectMetadata
} from '../src/server/bids/metadata'
import { addFile } from './fixture'

let root: string

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bids-metadata-'))
  await addFile(
    root,
    'participants.tsv',
    'participant_id\tcode\tage\n001\t007\t25\n00123456\t1e5\tn/a\n'
  )
  await addFile(
    root,
    'sub-001/sub-001_sessions.tsv',
    'session_id\tcode\n01\t0010\n'
  )
})

afterAll(() => rm(root, { recursive: true, force: true }))

test('codes are never numbers, also without a prefix', async () => {
  const inDataset = { id: 'x', datasetId: 'x' }
  const read = (name: string) =>
    readSubjectMetadata(root, { ...inDataset, name })
  expect(await read('001')).toEqual({ code: '007', age: '25' })
  expect(await read('00123456')).toEqual({ code: '1e5' })
  expect(await read('1')).toEqual({})
  expect(
    await readSessionMetadata(root, {
      ...inDataset,
      name: '01',
      subject: '001',
      subjectId: 'x'
    })
  ).toEqual({ code: '0010' })
})
