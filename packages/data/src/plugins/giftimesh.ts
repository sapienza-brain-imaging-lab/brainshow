import { NVMeshLoaders } from "@niivue/niivue"
import type { FileLoaders, MeshOpener } from "#/client"
import type { BrainFileData, Hemisphere } from "#/core"
import {
  BrainMeshData,
  type MeshOptions,
} from "#/meshes"

async function loadGiftiSurface(url: string, { loadFile }: FileLoaders) {
  const { positions, indices, anatomicalStructurePrimary } = await NVMeshLoaders.readGII(await loadFile(url))
  if (positions && indices) {
    return {
      positions,
      indices,
      hemisphere: anatomicalStructurePrimary
        ? ((anatomicalStructurePrimary.localeCompare("CortexLeft", undefined, {
            sensitivity: "base",
          }) === 0
            ? "L"
            : "R") as Hemisphere)
        : undefined,
    }
  }
  throw new Error("Unsupported GIFTI file")
}

export const openGiftiMesh: MeshOpener = (file: BrainFileData) => {
  if (file.extension !== "surf.gii") return
  return async (options: MeshOptions, loaders: FileLoaders) => {
    const {
      positions,
      indices,
      hemisphere: fileHemisphere,
    } = await loadGiftiSurface(file.url, loaders)
    const hemisphere = fileHemisphere ?? options.hemisphere
    if (hemisphere)
      return new BrainMeshData(file.name, hemisphere, positions, indices)
    throw new Error(
      "This mesh file does not define the AnatomicalStructurePrimary field",
    )
  }
}
