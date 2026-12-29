import type {
  BrainImageData,
  Catalog,
  RenderOptions,
  ShownImage
} from '@brainshow/data'
import { useCatalog, useImageData, useQueries } from '@brainshow/data/react'
import { createElement, useEffect } from 'react'
import { getFirstRange, getHistogram, type Histogram } from './histogram'

/** What depends on the values, that nobody has given yet */
function getInitialOptions(
  options: RenderOptions,
  histogram: Histogram,
  defaultThreshold: ReturnType<NonNullable<Catalog['getThreshold']>>
): RenderOptions {
  if (options.atlas) return options
  const range = getFirstRange(options.layer, histogram)
  if (options.layer === 'background') return { ...options, range }
  const { threshold } = options
  const isEmpty = Object.keys(threshold).length === 0
  return {
    ...options,
    range,
    threshold: (isEmpty && defaultThreshold) || threshold
  }
}

const needsRange = ({ render }: BrainImageData) =>
  !render.atlas && !render.range

/** Loads an image, and sets the options that depend on its values */
export function useInitializedImage({ image, meshes }: ShownImage) {
  const { getThreshold } = useCatalog()
  const data = useImageData(image, meshes)
  const imageResults = useQueries([image])
  const meshResults = useQueries(meshes)
  const error = [...imageResults, ...meshResults].find(
    ({ error }) => error
  )?.error
  // The image can have only one of the hemispheres
  const surfaces = (['L', 'R'] as const).filter((side) => image.getMesh(side))
  const isComplete =
    !!data &&
    meshResults.every(({ data }) => data) &&
    surfaces.every((side) => data.surface[side])

  const mustInitialize = isComplete && needsRange(data)
  useEffect(() => {
    // Another view may have just done it
    const current = image.getData()
    if (!mustInitialize || !current || !needsRange(current)) return
    const histogram = getHistogram(current)
    if (histogram)
      current.setRenderOptions((options) =>
        getInitialOptions(options, histogram, getThreshold?.(image))
      )
  }, [mustInitialize, image, getThreshold])

  return {
    data: isComplete ? data : undefined,
    hasMaps: !!data?.volume || surfaces.length > 0,
    error
  }
}

const ImageInitializer = ({ item }: { item: ShownImage }) => {
  useInitializedImage(item)
  return null
}

/** For the images that are shown without their settings */
export const ImageInitializers = ({ items }: { items: ShownImage[] }) =>
  items
    .filter(({ visible }) => visible)
    .map((item) => createElement(ImageInitializer, { key: item.id, item }))
