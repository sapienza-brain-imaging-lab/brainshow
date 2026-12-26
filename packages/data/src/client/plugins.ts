import type { BrainFileData } from '#/core'
import type { ImageFileContents, ImageOptions } from '#/images'
import type { BrainMeshData, MeshOptions } from '#/meshes'
import type { FileLoaders } from './loaders'

/** Reads a file: `loaders` download it from the server */
export type BrainFileLoader<T, O> = (
  options: O,
  loaders: FileLoaders
) => T | Promise<T>

/** Gives the function that reads a file, unless its format is another one */
export type BrainFileOpener<T, O> = (
  file: BrainFileData
) => BrainFileLoader<T, O> | undefined

export type ImageOpener = BrainFileOpener<ImageFileContents, ImageOptions>
export type MeshOpener = BrainFileOpener<BrainMeshData, MeshOptions>

/** Reads the files of a format */
export interface BrainshowPlugin {
  readonly name: string
  readonly openImage?: ImageOpener
  readonly openMesh?: MeshOpener
}

/** The first plugin that can read a file */
export function findLoader<T, O>(
  file: BrainFileData,
  openers: (BrainFileOpener<T, O> | undefined)[]
) {
  for (const open of openers) {
    const loader = open?.(file)
    if (loader) return loader
  }
  throw new Error(`Unsupported file ${file.name}.${file.extension}`)
}
