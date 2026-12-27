import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { buildIndex } from '../src/server/bids/indexer'
import { request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { createBidsClient } from '../src/client/api/client'
import { startServer } from '../src/server'
import { parsePath } from '../src/server/bids/parser'
import { getLayer } from '../src/server/bids/layer'
import { addFile, createDataset } from './fixture'

let dataset: Awaited<ReturnType<typeof createDataset>>
let server: Awaited<ReturnType<typeof startServer>>
let cache: string
let base: string

const start = () =>
  startServer({
    folders: [dataset.root],
    database: join(cache, 'index.sqlite'),
    port: 0
  })

beforeAll(async () => {
  for (const level of ['info', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
  dataset = await createDataset()
  cache = await mkdtemp(join(tmpdir(), 'bids-cache-'))
  server = await start()
  base = `http://localhost:${server.port}`
})

afterAll(async () => {
  await server.close()
  await dataset.remove()
  await rm(cache, { recursive: true, force: true })
})

const client = () => createBidsClient(base)
const findScans = async (query: object) =>
  (await client().service('bids/scans').find({ query })).data
const getScan = async (query: object) => {
  const scans = await findScans(query)
  expect(scans).toHaveLength(1)
  return client().service('bids/scans').get(scans[0]!.id)
}
const filePath = async (id?: string) =>
  id && (await server.app.service('bids/files').get(id)).path

describe('statistical models', () => {
  const folder = 'derivatives/glm-x'
  const subject = `${folder}/sub-1/func/sub-1_task-a_space-fsLR`
  const group = `${folder}/group-all/func/task-a_space-fsLR`
  const index = (...paths: string[]) => {
    const { scans, files, glmResults } = buildIndex('dataset', paths)
    const pathOf = (id?: string) =>
      [...files, ...scans].find((file) => file.id === id)?.path
    return { scans, glmResults, pathOf }
  }

  test('of a subject, with its images', () => {
    const { scans, glmResults, pathOf } = index(
      `${subject}_design.tsv`,
      `${subject}_design.json`,
      `${subject}_design.svg`,
      `${subject}_desc-adjusted_design.tsv`,
      `${subject}_events.tsv`,
      `${subject}_desc-adjusted_bold.dtseries.nii`,
      `${subject}_contrast-x_stat-t_boldmap.dscalar.nii`,
      `${subject.replace('fsLR', 'MNI')}_contrast-x_stat-t_boldmap.nii.gz`,
      `${subject.replace('glm-x', 'other')}_stat-t_boldmap.dscalar.nii`
    )
    expect(glmResults).toHaveLength(1)
    const [glm] = glmResults
    expect(glm).toMatchObject({ subject: '1', task: 'a', space: 'fsLR' })
    expect(pathOf(glm!.infoId)).toBe(`${subject}_design.json`)
    expect(pathOf(glm!.imageId)).toBe(`${subject}_design.svg`)
    expect(pathOf(glm!.adjustedId)).toMatch(/adjusted_design.tsv$/)
    expect(pathOf(glm!.eventsId)).toBe(`${subject}_events.tsv`)
    expect(glm!.rowsId).toBeUndefined()
    expect(pathOf(glm!.dataId)).toMatch(/adjusted_bold.dtseries.nii$/)
    expect(scans.map(({ glmResultId }) => glmResultId === glm!.id)).toEqual([
      true,
      true,
      false,
      false
    ])
  })

  test('of a group, with the subjects of its rows', () => {
    const { glmResults, pathOf } = index(
      `${group}_design.tsv`,
      `${group}_desc-subjects_design.tsv`,
      `${group}_desc-subjects_boldmap.dscalar.nii`
    )
    expect(glmResults).toHaveLength(1)
    expect(glmResults[0]).toMatchObject({ group: 'all' })
    expect(pathOf(glmResults[0]!.rowsId)).toMatch(/subjects_design.tsv$/)
    expect(pathOf(glmResults[0]!.dataId)).toMatch(/subjects_boldmap/)
  })

  test('are not those of other programs, nor incomplete ones', () => {
    expect(
      index(`${subject}_design.tsv`, `${subject}_design.json`).glmResults
    ).toEqual([])
    expect(
      index(`${group}_design.tsv`, `${group}_design.json`).glmResults
    ).toEqual([])
  })

  test('are given with the contents of their files', async () => {
    const files = {
      '_design.tsv': 'a\tb\n1\t0.5\n',
      '_design.json': '{"DegreesOfFreedom": 3}',
      '_desc-adjusted_design.tsv': 'a\n1\n',
      '_events.tsv': 'onset\ttrial_type\n0\tx\n',
      '_design.svg': '<svg/>'
    }
    const name = subject.replaceAll('sub-1', 'sub-01')
    for (const [end, text] of Object.entries(files))
      await addFile(dataset.root, name + end, text)
    const { id: datasetId } = (
      await client().service('bids/datasets').find()
    ).data[0]!
    await client().refresh(datasetId)
    const service = client().service('bids/glmresults')
    const { data } = await service.find({ query: { subject: '01' } })
    const glm = await service.get(data[0]!.id)
    expect(glm.info).toEqual({ DegreesOfFreedom: 3 })
    expect(glm.design).toEqual([
      ['a', 'b'],
      ['1', '0.5']
    ])
    expect(glm.adjusted).toEqual([['a'], ['1']])
    expect(glm.events).toEqual([
      ['onset', 'trial_type'],
      ['0', 'x']
    ])
    expect(glm.rows).toBeUndefined()
    expect(await client().readText(glm.imageId!)).toBe('<svg/>')
    await expect(client().readText('missing')).rejects.toThrow()
    await rm(join(dataset.root, folder), { recursive: true })
    await client().refresh(datasetId)
    expect((await service.find()).total).toBe(0)
  })
})

describe('index', () => {
  test.each([
    ['sub-1/anat/sub-1_T1w.nii.gz', 'anat'],
    ['sub-1/ses-a/anat/sub-1_ses-a_T1w.nii.gz', 'anat'],
    ['sub-1/func/sub-1_task-rest_run-01_bold.nii.gz', 'func'],
    ['sub-1/dwi/sub-1_dwi.bval', 'dwi'],
    ['sub-1/fmap/sub-1_dir-AP_epi.nii.gz', 'fmap'],
    ['sub-1/sub-1_sessions.tsv', 'subject'],
    ['sub-1/sub-1_scans.tsv', 'session'],
    ['derivatives/x/sub-1/anat/sub-1_desc-preproc_T1w.nii.gz', 'anat'],
    ['derivatives/x/sub-1/func/sub-1_task-rest_boldmap.nii', 'func'],
    ['derivatives/x/sub-1/func/sub-1_task-rest_boldmap.dscalar.nii', 'func'],
    ['derivatives/x/sub-1/anat/sub-1_dseg.nii', 'anat'],
    ['derivatives/x/group-all/func/task-rest_stat-t_boldmap.dscalar.nii', 'func'],
    ['derivatives/x/group-all/anat/space-fsLR_desc-rV6_mask.dscalar.nii', 'anat'],
    ['group-all/func/task-rest_bold.nii.gz', undefined],
    // It would belong to that subject
    ['derivatives/x/group-all/func/sub-1_task-rest_boldmap.nii', undefined],
    ['participants.tsv', 'dataset'],
    ['task-rest_bold.json', 'dataset'],
    ['sub-1/ses-a/anat/sub-1_T1w.nii.gz', undefined],
    ['sub-1/anat/sub-1_ses-a_T1w.nii.gz', undefined],
    ['sub-1/anat/notes.txt', undefined]
  ])('recognizes %s', (path, type) => {
    expect(parsePath(path)?.type).toBe(type)
  })

  test.each([
    ['parcels.dlabel.nii', 'atlas'],
    ['mask.label.gii', 'atlas'],
    ['dseg.nii.gz', 'atlas'],
    ['dseg.nii', 'atlas'],
    ['mask.nii.gz', 'region'],
    ['mask.dscalar.nii', 'region'],
    ['probseg.nii', 'region'],
    ['probseg.dscalar.nii', 'region'],
    ['boldmap.nii.gz', 'overlay'],
    ['boldmap.dscalar.nii', 'overlay'],
    ['bold.nii.gz', 'background'],
    ['T1w.nii.gz', 'background'],
    ['curv.dscalar.nii', 'background'],
    ['sulc.shape.gii', 'background']
  ])('gives the layer of %s', (name, layer) => {
    const file = parsePath(`derivatives/x/sub-1/anat/sub-1_${name}`)
    expect(getLayer(file!)).toBe(layer)
  })

  test('the results of groups are scans without a subject', () => {
    const prefix = 'derivatives/glm'
    const name = 'task-rest_space-fsLR_contrast-a_stat-t_boldmap'
    const mesh = (hemisphere: string) =>
      `${prefix}/group-all/anat/hemi-${hemisphere}_space-MNI152NLin6Asym_den-32k_midthickness.surf.gii`
    const subject = `${prefix}/sub-1/func/sub-1_${name}.dscalar.nii`
    const { subjects, files, scans } = buildIndex('dataset', [
      subject,
      ...['all', 'patient'].flatMap((group) =>
        ['json', 'dscalar.nii'].map(
          (extension) => `${prefix}/group-${group}/func/${name}.${extension}`
        )
      ),
      mesh('L'),
      mesh('R')
    ])
    expect(subjects.map(({ name }) => name)).toEqual(['1'])
    const path = (id?: string) => files.find((file) => file.id === id)?.path
    for (const group of ['all', 'patient']) {
      const folder = `${prefix}/group-${group}/func/${name}`
      const scan = scans.find((scan) => scan.path === `${folder}.dscalar.nii`)!
      expect(scan).toMatchObject({ group, contrast: 'a', layer: 'overlay' })
      expect(scan.subjectId).toBeUndefined()
      expect(scan.sidecarIds.map(path)).toEqual([`${folder}.json`])
      expect(path(scan.fiducialId)).toBe(mesh('L'))
      expect(path(scan.rightFiducialId)).toBe(mesh('R'))
    }
    // Also for the subjects that do not have their own
    const other = scans.find((scan) => scan.path === subject)!
    expect(path(other.fiducialId)).toBe(mesh('L'))
  })

  test('the surfaces of a group come before those of all the subjects', () => {
    const map = (owner: string, prefix = '') =>
      `derivatives/glm/${owner}/func/${prefix}task-rest_space-fsLR_boldmap.dscalar.nii`
    const mesh = (owner: string, prefix = '') =>
      `derivatives/prep/${owner}/anat/${prefix}hemi-L_space-fsLR_den-32k_midthickness.surf.gii`
    const { files, scans } = buildIndex('dataset', [
      map('group-a'),
      map('group-b'),
      map('sub-1', 'sub-1_'),
      mesh('group-all'),
      mesh('group-a'),
      mesh('sub-1', 'sub-1_')
    ])
    const find = (path: string) => {
      const scan = scans.find((scan) => scan.path === path)!
      return files.find(({ id }) => id === scan.fiducialId)?.path
    }
    expect(find(map('group-a'))).toBe(mesh('group-a'))
    expect(find(map('sub-1', 'sub-1_'))).toBe(mesh('sub-1', 'sub-1_'))
    // Those of another group are not used
    expect(find(map('group-b'))).toBe(mesh('group-all'))
  })

  test('gives the space of coordinates and the topology', () => {
    const folder = 'derivatives/prep/sub-1/ses-a'
    const anat = `${folder}/anat/sub-1_ses-a`
    const func = 'sub-1/ses-b/func/sub-1_ses-b_task-rest'
    const paths = [
      'sub-1/ses-a/anat/sub-1_ses-a_T1w.nii.gz',
      `${func}_bold.nii.gz`,
      `${anat}_desc-preproc_T1w.nii.gz`,
      `${anat}_space-MNI152NLin2009cAsym_desc-preproc_T1w.nii.gz`,
      `${anat}_hemi-L_midthickness.surf.gii`,
      `${anat}_hemi-L_space-fsLR_den-32k_midthickness.surf.gii`,
      `${anat}_hemi-L_space-MNI152NLin6Asym_den-32k_midthickness.surf.gii`,
      `${anat}_hemi-L_space-MNI152NLin6Asym_den-32k_inflated.surf.gii`,
      `${anat}_space-fsLR_den-91k_sulc.dscalar.nii`,
      `${anat}_hemi-L_sulc.shape.gii`,
      `derivatives/prep/${func}_space-T1w_boldref.nii.gz`,
      `derivatives/prep/${func}_boldref.nii.gz`,
      'derivatives/roi/sub-1/anat/sub-1_mask.nii.gz',
      'derivatives/prep/group-all/anat/hemi-L_space-fsLR_den-32k_pial.surf.gii'
    ]
    const { files, scans } = buildIndex('data', paths)
    const native = 'data/sub-1/ses-a'
    const mni = 'MNI152NLin6Asym'
    const found = paths.map((path) => {
      const scan = scans.find((scan) => scan.path === path)!
      return [scan.coordinateSpace, scan.topology]
    })
    expect(found).toEqual([
      [native, undefined],
      // The raw images of another session are not aligned
      ['data/sub-1/ses-b/func', undefined],
      [native, undefined],
      ['MNI152NLin2009cAsym', undefined],
      [native, native],
      [native, 'fsLR-32k'],
      [mni, 'fsLR-32k'],
      [mni, 'fsLR-32k'],
      [mni, 'fsLR-32k'],
      [undefined, native],
      // While the derivatives refer to the only anatomy of the subject
      [native, undefined],
      [`${native}/func`, undefined],
      [native, undefined],
      ['fsLR', 'fsLR-32k']
    ])
    // Images are shown on the subject, and surfaces keep their coordinates
    const fiducial = (path: string) => {
      const scan = scans.find((scan) => scan.path === path)!
      const file = files.find(({ id }) => id === scan.fiducialId)!
      return [file.path, scan.fiducialSpace]
    }
    expect(fiducial(paths[8]!)).toEqual([paths[5], native])
    expect(fiducial(paths[7]!)).toEqual([paths[6], mni])
  })

  test('surfaces have the same density as the scans', () => {
    const mesh = (density: string) =>
      `derivatives/atlases/group-all/anat/hemi-L_space-fsLR_den-${density}_midthickness.surf.gii`
    const map = (density: string) =>
      `derivatives/glm/group-b/func/task-rest_space-fsLR${density}_boldmap.dscalar.nii`
    const { files, scans } = buildIndex('dataset', [
      ...['164k', '32k', '59k', '74k'].map(mesh),
      ...['', '_den-91k', '_den-170k', '_den-74k'].map(map)
    ])
    const find = (density: string) => {
      const scan = scans.find(({ path }) => path === map(density))
      return files.find(({ id }) => id === scan!.fiducialId)?.path
    }
    expect(find('')).toBe(mesh('32k'))
    expect(find('_den-91k')).toBe(mesh('32k'))
    expect(find('_den-170k')).toBe(mesh('59k'))
    expect(find('_den-74k')).toBe(mesh('74k'))
  })

  test('only images have a layer, which can be used in queries', async () => {
    const backgrounds = await findScans({ layer: 'background' })
    expect(backgrounds.length).toBeGreaterThan(0)
    expect(backgrounds.every(({ dataType }) => dataType === 'image')).toBe(true)
    const [surface] = await findScans({ suffix: 'pial' })
    expect(surface).not.toHaveProperty('layer')
  })

  test('gives the merged sidecars alone', async () => {
    const [scan] = await findScans({ suffix: 'bold', derivative: 'raw' })
    const response = await fetch(`${base}/api/bids/sidecars/${scan!.id}`)
    expect(await response.json()).toEqual({ RepetitionTime: 1.5, TaskName: 'rest' })
    const missing = await fetch(`${base}/api/bids/sidecars/nothing`)
    expect(missing.status).toBe(404)
  })

  test('lists datasets, subjects, sessions and tasks', async () => {
    const datasets = await client().service('bids/datasets').find()
    expect(datasets.data).toEqual([
      {
        id: expect.any(String),
        name: 'Test dataset',
        derivatives: ['prep']
      }
    ])
    const details = await client()
      .service('bids/datasets')
      .get(datasets.data[0]!.id)
    expect(Object.keys(details.derivative!)).toEqual(['raw', 'prep'])
    expect(details).not.toHaveProperty('rootFolder')

    const subjects = await client().service('bids/subjects').find()
    expect(subjects).toMatchObject({ total: 2, skip: 0, limit: 100 })
    expect(subjects.data.map(({ name }) => name)).toEqual(['01', '02'])
    const get = (i: number) =>
      client().service('bids/subjects').get(subjects.data[i]!.id)
    expect((await get(0)).metadata).toEqual({ age: '25', sex: 'F' })
    expect((await get(1)).metadata).toEqual({ sex: 'M' })

    const sessions = await client().service('bids/sessions').find()
    expect(sessions.data).toMatchObject([{ name: 'a', subject: '01' }])
    const tasks = await client().service('bids/tasks').find()
    expect(tasks.data).toMatchObject([{ name: 'rest' }])
  })

  test('associates sidecars, events, confounds and originals', async () => {
    const raw = await getScan({ suffix: 'bold', derivative: 'raw' })
    expect(raw.run).toBe(1)
    expect(raw.info).toEqual({ RepetitionTime: 1.5, TaskName: 'rest' })
    expect(await filePath(raw.eventsId)).toMatch(/run-01_events.tsv$/)

    const prep = await getScan({ suffix: 'bold', derivative: 'prep' })
    expect(prep.original?.id).toBe(raw.id)
    expect(await filePath(prep.eventsId)).toMatch(/run-01_events.tsv$/)
    expect(await filePath(prep.confoundsId)).toMatch(/confounds_timeseries/)

    const anat = await getScan({ suffix: 'T1w', session: 'a', derivative: 'raw' })
    expect(anat.metadata).toEqual({ acq_time: 'morning' })
  })

  test('associates surfaces to their mid-thickness', async () => {
    const pial = await getScan({ suffix: 'pial' })
    expect(await filePath(pial.fiducialId)).toMatch(/midthickness/)
    expect(pial).toMatchObject({
      topology: 'fsLR-32k',
      coordinateSpace: `${pial.datasetId}/sub-01/ses-a`,
      fiducialSpace: pial.coordinateSpace
    })
  })

  test('associates segmentations to their tables', () => {
    const folder = 'derivatives/fmriprep'
    const anat = `${folder}/sub-01/anat/sub-01`
    const { files, scans } = buildIndex('test', [
      `${folder}/desc-aseg_dseg.tsv`,
      `${folder}/desc-aparcaseg_dseg.tsv`,
      `${folder}/seg-other_dseg.tsv`,
      `${anat}_desc-aseg_dseg.nii.gz`,
      `${anat}_desc-aparcaseg_dseg.nii.gz`,
      `${anat}_seg-other_dseg.nii.gz`,
      `${anat}_dseg.nii.gz`
    ])
    const table = (name: string) => {
      const scan = scans.find(({ path }) => path === `${anat}_${name}.nii.gz`)!
      return files.find(({ id }) => id === scan.labelsId)?.path
    }
    for (const name of ['desc-aseg', 'desc-aparcaseg', 'seg-other'])
      expect(table(`${name}_dseg`)).toBe(`${folder}/${name}_dseg.tsv`)
    expect(table('dseg')).toBeUndefined()
  })

  test('associates CIFTI files to both hemispheres', () => {
    const surface = (hemisphere: string, session = 'ses-a') =>
      `derivatives/prep/sub-01/${session}/anat/sub-01_${session}_hemi-${hemisphere}_space-fsLR_den-32k_midthickness.surf.gii`
    const sulc = (session: string) =>
      `derivatives/prep/sub-01/${session}/anat/sub-01_${session}_space-fsLR_den-91k_sulc.dscalar.nii`
    // Other derivatives may not specify any session
    const mask =
      'derivatives/regions/sub-01/anat/sub-01_space-fsLR_desc-rV6_mask.dscalar.nii'
    const { files, scans } = buildIndex('test', [
      surface('L'),
      surface('R'),
      sulc('ses-a'),
      sulc('ses-b'),
      mask
    ])
    const associated = (path: string) => {
      const scan = scans.find((scan) => scan.path === path)!
      return [scan.fiducialId, scan.rightFiducialId].map(
        (id) => files.find((file) => file.id === id)?.path
      )
    }
    expect(associated(sulc('ses-a'))).toEqual([surface('L'), surface('R')])
    expect(associated(mask)).toEqual([surface('L'), surface('R')])
    expect(associated(sulc('ses-b'))).toEqual([undefined, undefined])
    expect(associated(surface('R'))).toEqual([undefined, undefined])
  })
})

describe('queries', () => {
  test('$ne includes missing values', async () => {
    const scans = await findScans({ suffix: 'T1w', space: { $ne: 'MNI' } })
    expect(scans).toHaveLength(3)
    expect(
      await findScans({ suffix: 'T1w', space: { $nin: ['MNI'] } })
    ).toHaveLength(3)
  })

  test('combines clauses', async () => {
    const scans = await findScans({
      $or: [
        { suffix: 'pial', space: 'fsLR' },
        { suffix: 'T1w', space: { $ne: 'MNI' }, derivative: 'prep' }
      ]
    })
    expect(scans.map(({ suffix }) => suffix).sort()).toEqual(['T1w', 'pial'])
  })

  test('paginates', async () => {
    const find = ($skip: number) =>
      client().service('bids/scans').find({ query: { $limit: 2, $skip } })
    const [first, second] = [await find(0), await find(2)]
    expect(first.data).toHaveLength(2)
    expect(first.total).toBe(8)
    expect(second.data[0]!.path > first.data[1]!.path).toBe(true)
  })

  test.each([
    'nonsense=1',
    'rootFolder=/',
    '$sort[nonsense]=1',
    '$or[0][nonsense]=1',
    '$where=1'
  ])('rejects %s', async (query) => {
    const response = await fetch(`${base}/api/bids/datasets?${query}`)
    expect(response.status).toBe(400)
  })

  test('is read-only', async () => {
    const response = await fetch(`${base}/api/bids/datasets`, { method: 'POST' })
    expect(response.status).toBe(405)
  })
})

describe('http', () => {
  test('downloads files and revalidates them', async () => {
    const [scan] = await findScans({ subject: '02' })
    const url = `${base}/api/bids/files/${scan!.fileId}`
    const response = await fetch(url)
    expect(await response.text()).toBe('T1 of sub-02')
    expect(response.headers.get('content-disposition')).toContain(
      '"sub-02_T1w.nii"'
    )
    expect(response.headers.get('x-uncompressed-size')).toBe('12')
    const cached = await fetch(url, {
      headers: { 'if-none-match': response.headers.get('etag')! }
    })
    expect(cached.status).toBe(304)
  })

  test('does not let other websites read the data', async () => {
    const response = await fetch(`${base}/api/bids/datasets`, {
      headers: { origin: 'https://evil.example' }
    })
    expect(response.headers.has('access-control-allow-origin')).toBe(false)
    const status = await new Promise((resolve) =>
      httpRequest(
        `${base}/api/bids/datasets`,
        { headers: { host: 'evil.example' } },
        (res) => resolve(res.resume().statusCode)
      ).end()
    )
    expect(status).toBe(421)
  })

  test('refuses to expose data without authentication', async () => {
    await expect(
      startServer({ folders: [], database: ':memory:', host: '0.0.0.0' })
    ).rejects.toThrow(/Without a public URL/)
  })
})

describe('changes', () => {
  async function listen() {
    const controller = new AbortController()
    const { body } = await fetch(`${base}/api/events`, {
      signal: controller.signal
    })
    const reader = body!.pipeThrough(new TextDecoderStream()).getReader()
    await reader.read()
    return {
      next: async () => (await reader.read()).value,
      stop: () => controller.abort()
    }
  }

  test('follows files added and removed while running', async () => {
    const events = await listen()
    await addFile(dataset.root, 'sub-03/anat/sub-03_T1w.nii.gz', 'new')
    expect(await events.next()).toContain('"event":"indexed"')
    await vi.waitFor(
      async () => {
        const [scan] = await findScans({ subject: '03' })
        const { data } = await client()
          .service('bids/subjects')
          .find({ query: { name: '03' } })
        expect(scan?.subjectId).toBe(data[0]!.id)
      },
      { timeout: 5000 }
    )
    await rm(join(dataset.root, 'sub-03'), { recursive: true })
    await vi.waitFor(
      async () => {
        const { total } = await client().service('bids/subjects').find()
        expect(total).toBe(2)
      },
      { timeout: 5000 }
    )
    expect(server.events.size).toBe(1)
    events.stop()
    await vi.waitFor(() => expect(server.events.size).toBe(0))
  })

  test('realigns the database on restart, keeping the IDs', async () => {
    const [before] = await findScans({ subject: '02' })
    await server.close()
    await rm(join(dataset.root, 'sub-01'), { recursive: true })
    await addFile(dataset.root, 'sub-04/anat/sub-04_T1w.nii.gz', 'new')
    await writeFile(join(dataset.root, '.bidsignore'), 'derivatives/\n')
    server = await start()
    base = `http://localhost:${server.port}`
    const scans = await findScans({})
    expect(scans.map(({ subject }) => subject)).toEqual(['02', '04'])
    expect(scans[0]!.id).toBe(before!.id)
  })
})
