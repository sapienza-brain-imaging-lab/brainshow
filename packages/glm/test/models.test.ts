import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createBidsClient } from '@brainshow/bids/client'
import { startServer } from '@brainshow/bids/server'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { glmExtension } from '../src/server'

const folder = 'derivatives/glm-x'
const subject = `${folder}/sub-1/func/sub-1_task-a_space-fsLR`
const group = `${folder}/group-all/func/task-a_space-fsLR`
const description = (DatasetType: string) =>
  JSON.stringify({ Name: 'Test', BIDSVersion: '1.9.0', DatasetType })

const files: Record<string, string> = {
  'dataset_description.json': description('raw'),
  [`${folder}/dataset_description.json`]: description('derivative'),
  [`${subject}_design.tsv`]: 'a\tb\n1\t0.5\n',
  [`${subject}_design.json`]: '{"DegreesOfFreedom": 3}',
  [`${subject}_desc-adjusted_design.tsv`]: 'a\n1\n',
  [`${subject}_desc-filtered_design.tsv`]: 'a\tb\n2\t3\n',
  [`${subject}_events.tsv`]: 'onset\ttrial_type\n0\tx\n',
  [`${subject}_desc-adjusted_bold.dtseries.nii`]: '',
  [`${subject}_contrast-x_stat-t_boldmap.dscalar.nii`]: '',
  // Without a model in the same space, or in the same folder
  [`${subject.replace('fsLR', 'MNI')}_contrast-x_stat-t_boldmap.nii.gz`]: '',
  [`${subject.replace('glm-x', 'other')}_stat-t_boldmap.dscalar.nii`]: '',
  [`${group}_design.tsv`]: 'mean\n1\n',
  [`${group}_desc-subjects_design.tsv`]: 'subject\n1\n',
  [`${group}_desc-subjects_boldmap.dscalar.nii`]: '',
  // Of other programs, or incomplete
  [`${subject.replaceAll('sub-1', 'sub-2')}_design.tsv`]: 'a\n1\n',
  [`${subject.replaceAll('sub-1', 'sub-2')}_design.json`]: '{}',
  [`${group.replace('all', 'some')}_design.tsv`]: 'a\n1\n'
}

let root: string
let server: Awaited<ReturnType<typeof startServer>>

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  root = await mkdtemp(join(tmpdir(), 'brainshow-glm-'))
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await writeFile(join(root, path), text)
  }
  server = await startServer({
    folders: [root],
    database: ':memory:',
    port: 0,
    extensions: [glmExtension]
  })
})
afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true })
})

const client = () => createBidsClient(`http://localhost:${server.port}`)

async function getModel(owner: { subject?: string; group?: string }) {
  const results = client().service('bids/results')
  const { data } = await results.find({ query: owner })
  expect(data).toHaveLength(1)
  const model = await results.get(data[0]!.id)
  const scans = await client()
    .service('bids/scans')
    .find({ query: { resultId: model.id } })
  return { model, images: scans.data.map(({ path }) => path) }
}

test('the model of a subject has its contents and its images', async () => {
  const { model, images } = await getModel({ subject: '1' })
  expect(model).toMatchObject({ resultType: 'glm', task: 'a', space: 'fsLR' })
  expect(model.files.data).toBeDefined()
  expect(model.contents).toEqual({
    design: [
      ['a', 'b'],
      ['1', '0.5']
    ],
    info: { DegreesOfFreedom: 3 },
    adjusted: [['a'], ['1']],
    filtered: [
      ['a', 'b'],
      ['2', '3']
    ],
    events: [
      ['onset', 'trial_type'],
      ['0', 'x']
    ]
  })
  expect(images).toEqual([
    `${subject}_contrast-x_stat-t_boldmap.dscalar.nii`,
    `${subject}_desc-adjusted_bold.dtseries.nii`
  ])
})

test('the model of a group has the subjects of its rows', async () => {
  const { model, images } = await getModel({ group: 'all' })
  expect(model.contents).toEqual({
    design: [['mean'], ['1']],
    rows: [['subject'], ['1']]
  })
  expect(images).toEqual([`${group}_desc-subjects_boldmap.dscalar.nii`])
})

test('incomplete models are ignored', async () => {
  expect((await client().service('bids/results').find()).total).toBe(2)
})
