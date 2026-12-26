import type { AnyNumberArray, BrainFileData, Hemisphere } from '#/core'
import type { ImageGrid } from '#/images'
import {
  compress,
  decompress,
  type EncodedModel,
  encodeScalars,
  encodeVolume,
  hideValues
} from './nifti'

/** A file to be saved: the extension is already known while it is prepared */
export type ExportedFile = {
  /** Without the first dot, e.g. "nii.gz" */
  readonly extension: string
  readonly content: Promise<Blob>
}

/** The values of each part of an image */
export type PartValues = {
  readonly [P in Hemisphere | 'volume']?: AnyNumberArray
}

/** An image without a file of its own, or whose format cannot be written */
export function createFile(
  grid: ImageGrid,
  values: PartValues,
  { name, space }: { name: string; space: string }
): ExportedFile {
  const hasSurface = !!values.L || !!values.R
  const encode = () => {
    if (!hasSurface) {
      const data = Float32Array.from(values.volume!)
      return encodeVolume(grid.volume!, data, space.startsWith('MNI'))
    }
    const models = getModels(grid).filter(({ part }) => part && values[part])
    const data = Float32Array.from(
      models.flatMap(({ part, indices }) =>
        indices.map((index) => values[part!]![index]!)
      )
    )
    return encodeScalars(models, data, name, grid.volume)
  }
  const extension = hasSurface ? 'dscalar.nii' : 'nii.gz'
  const prepare = async () => {
    const bytes = encode()
    return new Blob([hasSurface ? bytes : await compress(bytes)])
  }
  return { extension, content: prepare() }
}

/** The same file, without the values that are not a number here */
export function filterFile(
  { extension, isCompressed }: BrainFileData,
  original: Promise<ArrayBuffer>,
  { models }: ImageGrid,
  values: PartValues
): ExportedFile {
  const prepare = async () => {
    const bytes = await decompress(new Uint8Array(await original))
    // In the order of the file
    const shown = models
      ? models.flatMap(({ part, indices }) => {
          const all = part && values[part]
          return indices.map((index) => all?.[index] ?? Number.NaN)
        })
      : values.volume!
    hideValues(bytes, shown.length, (index) => Number.isNaN(shown[index]))
    return new Blob([isCompressed ? await compress(bytes) : bytes])
  }
  return {
    extension: isCompressed ? `${extension}.gz` : extension,
    content: prepare()
  }
}

type Model = EncodedModel & { part?: Hemisphere | 'volume' }

/** Those of the file or, if it has none, everything */
function getModels({ models, surface, volume }: ImageGrid): Model[] {
  if (models) return [...models]
  const all = (size: number) => Array.from({ length: size }, (_, i) => i)
  const sides = (['L', 'R'] as const).flatMap((part) => {
    const numVertices = surface[part]?.numVertices
    const structure = `CIFTI_STRUCTURE_CORTEX_${part === 'L' ? 'LEFT' : 'RIGHT'}`
    return numVertices === undefined
      ? []
      : [{ part, structure, numVertices, indices: all(numVertices) }]
  })
  if (!volume) return sides
  const size = volume.dims.reduce((a, b) => a * b)
  return [
    ...sides,
    { part: 'volume', structure: 'CIFTI_STRUCTURE_OTHER', indices: all(size) }
  ]
}
