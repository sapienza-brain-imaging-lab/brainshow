import { NVImage } from "@niivue/niivue"
import type { FileLoaders, ImageOpener } from "#/client"
import type { BrainFileData, Hemisphere, VoxelArray } from "../core"
import {
  type BrainModel,
  createImageDataArray,
  type ImageOptions,
  type SurfaceInfo,
  type VolumeInfo,
} from "../images"
import {
  type CiftiBrainModel,
  type CiftiSurfaceBrainModel,
  decodeCiftiExtension,
  isCifti2,
} from "./cifti2_header"

export const openCifti2: ImageOpener = (file: BrainFileData) => {
  if (!file.extension.endsWith(".nii")) return
  return async (options: ImageOptions, { loadFile }: FileLoaders) => {
    const buffer = await loadFile(file.url)
    const image = await NVImage.new(
      prepareHeader(buffer),
      file.name,
      "",
      1,
      null,
      NaN,
      NaN,
      true,
      0.02,
      false,
      false,
      "",
      0,
      1, // .NII,
      NaN,
      NaN,
      true,
      null,
      0,
      undefined,
    )
    if (!isCifti2(image))
      throw new Error("This file does not contain a valid CIFTI-2 extension.")

    const { metadata, dimensions } = decodeCiftiExtension(image)
    if (
      dimensions.length !== 2 ||
      !["SERIES", "SCALARS", "LABELS"].includes(dimensions[0]!.type) ||
      dimensions[1]!.type !== "BRAIN_MODELS"
    )
      throw new Error("Unsupported CIFTI-2 file")

    const lut =
      dimensions[0]!.type === "LABELS" ? dimensions[0]!.maps[0]!.lut : undefined
    const numFrames = image.hdr!.dims[5]!
    for (const key of Object.keys(metadata)) file.metadata[key] = metadata[key]

    return {
      dataType: image.hdr!.datatypeCode,
      numFrames,
      volume: getVolumeModel(image, dimensions[1]!.models),
      surface: {
        L: getSurfaceModel(
          image,
          dimensions[1]!.models,
          "CIFTI_STRUCTURE_CORTEX_LEFT",
        ),
        R: getSurfaceModel(
          image,
          dimensions[1]!.models,
          "CIFTI_STRUCTURE_CORTEX_RIGHT",
        ),
      },
      models: getModels(dimensions[1]!.models),
      colormapLabel: options.colormapLabel ?? lut,
      colormapNegative: image.colormapNegative,
      colormapInvert: image.colormapInvert,
      global_min: image.global_min,
      global_max: image.global_max,
      cal_min: image.cal_min,
      cal_max: image.cal_max,
      cal_minNeg: image.cal_minNeg,
      cal_maxNeg: image.cal_maxNeg,
    }
  }
}

/**
 * CIFTI-2 files have maps in the 5th dimension and vertices in the 6th one, but
 * the reader used by Niivue ignores the latter, and would only load the first
 * vertex. Since the order of data is the same, we move it to the 4th one. Some
 * files, as those of HCP, have no voxel size, which Niivue reports as an error.
 */
function prepareHeader(buffer: ArrayBuffer) {
  if (buffer.byteLength < 540) return buffer
  const header = new DataView(buffer)
  const littleEndian = header.getInt32(0, true) === 540
  if (!littleEndian && header.getInt32(0) !== 540) return buffer // not NIfTI-2
  const offset = (dimension: number) => 16 + 8 * dimension
  const numElements = header.getBigInt64(offset(6), littleEndian)
  if (numElements > 1n && header.getBigInt64(offset(4), littleEndian) <= 1n) {
    header.setBigInt64(offset(4), numElements, littleEndian)
    header.setBigInt64(offset(6), 1n, littleEndian)
  }
  for (const dimension of [1, 2, 3]) {
    const position = 104 + 8 * dimension
    if (header.getFloat64(position, littleEndian) === 0)
      header.setFloat64(position, 1, littleEndian)
  }
  return buffer
}

const parts: Record<string, Hemisphere> = {
  CIFTI_STRUCTURE_CORTEX_LEFT: "L",
  CIFTI_STRUCTURE_CORTEX_RIGHT: "R",
}

const getModels = (models: CiftiBrainModel[]): BrainModel[] =>
  [...models]
    .sort((a, b) => a.indexOffset - b.indexOffset)
    .map((model) => ({
      structure: model.brainStructure,
      ...(model.type === "VOLUME"
        ? { part: "volume", indices: model.voxelIndices }
        : {
            part: parts[model.brainStructure],
            indices: model.vertexIndices,
            numVertices: model.numVertices,
          }),
    }))

function getVolumeModel(
  image: NVImage,
  brainModels: CiftiBrainModel[],
): VolumeInfo | undefined {
  const models = brainModels.filter((model) => model.type === "VOLUME")
  if (models.length === 0) return

  let columnIndices: number[] = []
  let elementIndices: number[] = []
  for (const model of models) {
    columnIndices = columnIndices.concat(createIndices(model))
    elementIndices = elementIndices.concat(model.voxelIndices)
  }
  const dims = models[0]!.dims
  const numFrames = image.hdr!.dims[5]!
  const labels = new Uint8Array(dims[0] * dims[1] * dims[2])
  for (const [i, { voxelIndices }] of models.entries())
    for (const index of voxelIndices) labels[index] = i + 1

  return {
    dims,
    structures: {
      labels,
      names: models.map(({ brainStructure }) => brainStructure),
    },
    pixdims: [0, 1, 2].map((axis) =>
      Math.hypot(...[0, 4, 8].map((row) => models[0]!.space[row + axis]!)),
    ) as [number, number, number],
    affine: models[0]!.space,
    loadData: async (frame: number, output?: VoxelArray) => {
      const input = image.img!
      output = output ?? createImageDataArray(dims, image.hdr!.datatypeCode)
      for (let i = 0; i < columnIndices.length; i++) {
        output[elementIndices[i]!] =
          input[frame + numFrames * columnIndices[i]!]!
      }
      return output
    },
    getSeries: createSeriesReader(image, elementIndices, columnIndices),
  }
}

function getSurfaceModel(
  image: NVImage,
  brainModels: CiftiBrainModel[],
  structure: string,
): SurfaceInfo | undefined {
  const model = brainModels.find(
    (model) => model.type === "SURFACE" && model.brainStructure === structure,
  ) as CiftiSurfaceBrainModel
  if (!model) return

  const columnIndices = createIndices(model)
  const elementIndices = model.vertexIndices
  const numFrames = image.hdr!.dims[5]!
  const numVertices = model.numVertices

  return {
    numVertices,
    loadData: async (frame: number, output?: VoxelArray) => {
      const input = image.img!
      output =
        output ?? createImageDataArray([numVertices], image.hdr!.datatypeCode)
      for (let i = 0; i < columnIndices.length; i++) {
        output[elementIndices[i]!] =
          input[frame + numFrames * columnIndices[i]!]!
      }
      return output
    },
    getSeries: createSeriesReader(image, elementIndices, columnIndices),
  }
}

/** In the file, the values of an element are all together */
function createSeriesReader(
  image: NVImage,
  elementIndices: number[],
  columnIndices: number[],
) {
  let columns: Map<number, number> | undefined
  return (index: number) => {
    columns ??= new Map(elementIndices.map((e, i) => [e, columnIndices[i]!]))
    const column = columns.get(index)
    if (column === undefined) return
    const numFrames = image.hdr!.dims[5]!
    const start = numFrames * column
    return image.img!.subarray(start, start + numFrames) as VoxelArray
  }
}

function createIndices({
  indexOffset,
  indexCount,
}: {
  indexOffset: number
  indexCount: number
}) {
  return Array.from({ length: indexCount }, (_, i) => i + indexOffset)
}
