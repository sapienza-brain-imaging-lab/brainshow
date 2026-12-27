import type { BrainLocation } from '#/core'
import {
  type BrainPosition,
  getPointPosition,
  getVertexPosition
} from '#/meshes'
import type { BrainImageData } from './image'
import type { MapSource } from './region'
import type { BrainValue } from './types'

/** Where a voxel or a vertex is */
export type Place = {
  /** As in the file, without prefixes, e.g. `THALAMUS_LEFT`; volumes may not tell it */
  readonly structure?: string
  /** That of an atlas, or the structure as "Thalamus left", if any is known */
  readonly name?: string
  /** In mm, in the space of the volume or of the surface */
  readonly point: BrainLocation
  readonly position: BrainPosition
}

/** An atlas only names the points whose structure is not already in the file */
export function getPlace(
  source: MapSource,
  index: number,
  atlas?: BrainImageData
): Place {
  if (source.type === 'surface') {
    const { mesh } = source
    const position = getVertexPosition(mesh, index)
    const structure = mesh.hemisphere === 'L' ? 'CORTEX_LEFT' : 'CORTEX_RIGHT'
    return {
      structure,
      name: getLabel(atlas?.getValueAt(position)) ?? describe(structure),
      point: position.points[mesh.space]!,
      position
    }
  }
  const { data, image } = source.map
  const voxel = data.getVoxel(index)
  const point = data.vox2mm(voxel)
  const position = getPointPosition(image.file.space, point)
  const structure = data.getStructure(voxel)?.replace(/^CIFTI_STRUCTURE_/, '')
  // Not the label of a vertex nearby
  const value = structure ? undefined : atlas?.getValueAt(position)
  return {
    structure,
    name: structure
      ? describe(structure)
      : getLabel(value?.type === 'volume' ? value : undefined),
    point,
    position
  }
}

/** From THALAMUS_LEFT to "Thalamus left" */
const describe = (structure: string) =>
  structure.charAt(0) + structure.slice(1).toLowerCase().replaceAll('_', ' ')

/** Unless it is that of the background */
export const getLabel = (value?: BrainValue) =>
  value?.label && !/^(\?+|unknown|background)$/i.test(value.label)
    ? value.label
    : undefined
