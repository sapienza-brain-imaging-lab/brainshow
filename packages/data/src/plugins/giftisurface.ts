import { NVMeshLoaders } from "@niivue/niivue"
import type { FileLoaders, ImageOpener } from "#/client"
import type { BrainFileData, Hemisphere, VoxelArray } from "#/core"
import {
  ImageDataType,
  type ImageOptions,
} from "#/images"

export const openGiftiImage: ImageOpener = (file: BrainFileData) => {
  if (
    file.extension === "surf.gii" ||
    file.extension === "coord.gii" ||
    file.extension === "topo.gii" ||
    !file.extension.endsWith(".gii")
  )
    return
  return async (options: ImageOptions, { loadFile }: FileLoaders) => {
    const buffer = await loadFile(file.url)
    const {
      scalars: values,
      colormapLabel,
      anatomicalStructurePrimary,
    } = await NVMeshLoaders.readGII(buffer)
    if (colormapLabel) {
      const { min = 0 } = colormapLabel
      colormapLabel.labels ??= []
      for (const [key, name] of readLabelNames(buffer))
        colormapLabel.labels[key - min] = name
    }

    const hemisphere = anatomicalStructurePrimary
      ? anatomicalStructurePrimary.localeCompare("CortexLeft", undefined, {
          sensitivity: "base",
        }) === 0
        ? "L"
        : "R"
      : ((file.properties.hemisphere as Hemisphere) ?? "L")

    // The values of all the frames, one after the other
    const numVertices = readFrameSize(buffer) ?? values.length
    const loadData = async (frame: number, output?: VoxelArray) => {
      const start = frame * numVertices
      const frameValues = values.subarray(start, start + numVertices)
      if (!output) return frameValues.slice()
      output.set(frameValues)
      return output
    }

    return {
      dataType: ImageDataType.FLOAT32,
      numFrames: Math.floor(values.length / numVertices),
      surface: {
        [hemisphere]: {
          numVertices,
          loadData,
        },
      },
      colormapLabel: options.colormapLabel ?? colormapLabel,
    }
  }
}

/** Time series have an array of data for each frame, all of the same size */
function readFrameSize(buffer: ArrayBuffer) {
  const text = new TextDecoder().decode(buffer)
  const [tag] = /<DataArray\s[^>]*>/.exec(text) ?? []
  if (!tag) return
  return [...tag.matchAll(/\bDim\d="(\d+)"/g)].reduce(
    (size, [, length]) => size * Number(length),
    1,
  )
}

const entities: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
}

/** Niivue only reads the names in CDATA sections, but they can be plain text */
export function readLabelNames(buffer: ArrayBuffer): Map<number, string> {
  const text = new TextDecoder().decode(buffer)
  const [table = ""] = /<LabelTable>.*?<\/LabelTable>/s.exec(text) ?? []
  const labels = table.matchAll(/<Label\s([^>]*)>(.*?)<\/Label>/gs)
  return new Map(
    [...labels].map(([, attributes, content]) => {
      const key = Number(/\bKey="(-?\d+)"/.exec(attributes!)?.[1])
      const cdata = /<!\[CDATA\[(.*?)\]\]>/s.exec(content!)?.[1]
      const name =
        cdata ??
        content!.replace(/&(lt|gt|quot|apos|amp);/g, (_, name) => entities[name]!)
      return [key, name.trim()]
    }),
  )
}
