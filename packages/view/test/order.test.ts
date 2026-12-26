import type { BrainImage, LayerKind } from '@brainshow/data'
import { expect, test } from 'vitest'
import { getLayers } from '../src/view/layers'

const image = (name: string, layer?: LayerKind, hasVolume = true) =>
  ({
    // Without a layer, it is not loaded yet
    getData: () =>
      layer && { render: { layer }, volume: hasVolume ? name : undefined }
  }) as unknown as BrainImage

const getNames = (...images: BrainImage[]) =>
  getLayers(images, ({ volume }) =>
    volume ? [volume as unknown as string] : []
  ).map(
    ({ map, layer }) => `${layer} ${map}`
  )

test('images are ordered by their layers', () => {
  expect(
    getNames(
      image('atlas', 'region'),
      image('first', 'overlay'),
      image('surface', 'background', false),
      image('T1w', 'background'),
      image('T2w', 'background'),
      image('second', 'overlay'),
      image('loading')
    )
  ).toEqual([
    'background T1w',
    'overlay first',
    'overlay second',
    'region atlas'
  ])
})

test('regions can be shown without a background', () => {
  expect(getNames(image('mask', 'region'))).toEqual(['region mask'])
})
