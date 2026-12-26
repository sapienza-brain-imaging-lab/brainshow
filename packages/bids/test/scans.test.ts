import type { BrainshowClient, ImageOptions } from '@brainshow/data'
import { expect, test } from 'vitest'
import {
  getScansToShow,
  openScanImage,
  openScanMesh
} from '../src/client/api/scans'
import { buildIndex } from '../src/server/bids/indexer'
import type { Scan } from '../src/shared'

/** Only gives back the options */
const client = {
  openImage: (options: object) => options,
  openMesh: (options: object) => options
} as unknown as BrainshowClient

const folder = 'derivatives/x/sub-1/anat/sub-1'
const { scans } = buildIndex('test', [
  `${folder}_T1w.nii.gz`,
  `${folder}_T1w.json`,
  `${folder}_dseg.nii.gz`,
  `${folder}_mask.dscalar.nii`,
  `${folder}_boldmap.nii.gz`,
  `${folder}_curv.dscalar.nii`,
  `${folder}_hemi-L_midthickness.surf.gii`,
  `${folder}_hemi-R_midthickness.surf.gii`,
  `${folder}_hemi-L_sulc.shape.gii`,
  `${folder}_hemi-R_sulc.shape.gii`,
  `${folder}_hemi-R_thickness.shape.gii`
])
const find = (name: string) =>
  scans.find(({ path }) => path.startsWith(`${folder}_${name}`)) as Scan
const open = (scan: Scan, options?: ImageOptions) =>
  openScanImage(client, scan, options) as unknown as ImageOptions

test('images are opened in the layer given by the server', () => {
  const layers = ['T1w', 'dseg', 'mask', 'boldmap', 'curv'].map((name) => {
    const { layer, atlas } = open(find(name)).render!
    return [name, layer, atlas ?? false]
  })
  expect(layers).toEqual([
    ['T1w', 'background', false],
    ['dseg', 'region', true],
    ['mask', 'region', false],
    ['boldmap', 'overlay', false],
    ['curv', 'background', false]
  ])
})

test('images have the name of their file, also if it is compressed', () => {
  expect(open(find('boldmap'))).toMatchObject({ name: 'sub-1_boldmap.nii.gz' })
  expect(open(find('mask'))).toMatchObject({ name: 'sub-1_mask.dscalar.nii' })
})

test('the given options prevail', () => {
  const same = { layer: 'region', atlas: false, opacity: 0.5 } as const
  expect(open(find('mask'), { render: same }).render).toMatchObject({
    ...same,
    colormap: 'warm'
  })
  // Without the defaults of the other layer
  const other = { layer: 'overlay', opacity: 0.5 } as const
  expect(open(find('mask'), { render: other }).render).toEqual(other)
})

test('images get their metadata from the sidecars, if there are any', () => {
  expect(open(find('T1w'))).toMatchObject({
    metadataUrl: `/bids/sidecars/${find('T1w').id}`
  })
  expect(open(find('curv'))).toMatchObject({ metadataUrl: undefined })
})

test('surfaces know their hemisphere', () => {
  expect(openScanMesh(client, find('hemi-L_mid'))).toMatchObject({ hemisphere: 'L' })
})

test('the surfaces shown with an image are only meshes', () => {
  expect(
    getScansToShow(find('mask')).map(({ dataType }) => dataType)
  ).toEqual(['image', 'surface', 'surface'])
})

test('the files of the two hemispheres are the same image', () => {
  const [left, right] = [find('hemi-L_sulc'), find('hemi-R_sulc')]
  const image = open(left)
  expect(image).toMatchObject({
    name: 'sub-1_sulc.shape.gii',
    url: `/bids/files/${left.fileId}`,
    rightUrl: `/bids/files/${right.fileId}`,
    properties: { subject: '1' }
  })
  expect(open(right)).toEqual(image)
  for (const scan of [left, right])
    expect(
      getScansToShow(scan)
        .slice(1)
        .map(({ hemisphere, fileId }) => [hemisphere, fileId])
    ).toEqual([
      ['L', find('hemi-L_mid').fileId],
      ['R', find('hemi-R_mid').fileId]
    ])
})

test('a hemisphere can also be alone', () => {
  const scan = find('hemi-R_thickness')
  expect(open(scan)).toMatchObject({
    url: `/bids/files/${scan.fileId}`,
    properties: { hemisphere: 'R' }
  })
  expect(open(scan)).not.toHaveProperty('rightUrl')
  expect(getScansToShow(scan).slice(1)).toMatchObject([
    { hemisphere: 'R', fileId: find('hemi-R_mid').fileId }
  ])
})
