import { NVImage } from "@niivue/niivue"
import type { FileLoaders, ImageOpener } from "#/client"
import type { BrainFileData, NumberArray, VoxelArray } from "#/core"
import { ImageDataType, type ImageOptions } from "#/images"
import { createLabelColorMap, loadLabels } from "./labels"

async function openImage(file: BrainFileData, { loadFile }: FileLoaders) {
  const buffer = await loadFile(file.url)
  return NVImage.new(
    buffer,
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
}

export const openNifti: ImageOpener = (file: BrainFileData) => {
  if (file.extension !== "nii") return
  return async (options: ImageOptions, loaders: FileLoaders) => {
    const [image, fileLabels] = await Promise.all([
      openImage(file, loaders),
      file.additionalUrl
        ? loadLabels(loaders, file.additionalUrl)
        : undefined,
    ])

    // Niivue scales the intensity range (cal_min etc.) but not the values
    const { scl_slope, scl_inter } = image.hdr!
    const slope = Number.isFinite(scl_slope) && scl_slope !== 0 ? scl_slope : 1
    const inter = Number.isFinite(scl_inter) ? scl_inter : 0
    const isScaled = slope !== 1 || inter !== 0
    const scale = (value: number) => value * slope + inter

    const colormapLabel =
      options.colormapLabel ??
      fileLabels ??
      (options.discrete ? generateLabels(image.img!, scale) : undefined)

    // Niivue only supports labels saved as integers of at most 16 bits
    let dataType: ImageDataType = image.hdr!.datatypeCode
    const mustRound =
      options.discrete &&
      (isScaled ||
        ![
          ImageDataType.UINT8,
          ImageDataType.INT16,
          ImageDataType.UINT16,
        ].includes(dataType))
    if (mustRound) dataType = ImageDataType.UINT16
    else if (isScaled) dataType = ImageDataType.FLOAT32

    const loadData = async (frame: number, output?: VoxelArray) => {
      const dims = image.hdr!.dims
      const numElements = dims[1]! * dims[2]! * dims[3]!
      const array = image.img!
      if (!output && isScaled) output = new Float32Array(numElements)
      if (output) {
        let src = numElements * frame,
          dest = 0
        while (dest < numElements) {
          const value = scale(array[src++]!)
          output[dest++] = mustRound ? Math.round(value) : value
        }
        return output
      }
      return array.slice(numElements * frame, numElements * (frame + 1))
    }

    return {
      dataType,
      numFrames: image.nFrame4D!,
      volume: {
        dims: image.hdr!.dims.slice(1, 4) as NumberArray<3>,
        pixdims: image.hdr!.pixDims.slice(1, 4) as NumberArray<3>,
        affine: ([] as number[]).concat(
          ...image.hdr!.affine,
        ) as NumberArray<16>,
        loadData,
      },
      surface: {},
      colormapLabel: colormapLabel,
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

function generateLabels(
  values: ArrayLike<number>,
  scale: (value: number) => number,
) {
  const indices = new Set<number>()
  let previous = 0
  for (let i = 0; i < values.length; i++) {
    const value = scale(values[i]!)
    if (value === previous) continue
    previous = value
    if (value > 0) indices.add(Math.round(value))
  }
  return indices.size > 0
    ? createLabelColorMap(
        [...indices]
          .sort((a, b) => a - b)
          .map((index) => ({ index, name: `Label ${index}` })),
      )
    : undefined
}
