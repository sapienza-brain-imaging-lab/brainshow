import type { BidsEntities, Scan } from './types'

/**
 * Vertices of each hemisphere. The density of CIFTI files is often the number of
 * all their vertices and voxels instead, and the usual one of fsLR is omitted.
 */
function meshDensity({ space, density }: BidsEntities) {
  if (space !== 'fsLR') return density
  if (!density || density === '91k') return '32k'
  return density === '170k' ? '59k' : density
}

/** Whether a scan is a surface, or an image defined on a surface */
export const isOnSurface = ({
  dataType,
  extension
}: Pick<Scan, 'dataType' | 'extension'>) =>
  dataType === 'surface' || extension !== 'nii'

type NamedFile = Pick<Scan, 'dataType' | 'extension' | 'type'> & BidsEntities

/** Of the vertices: the coordinates of these surfaces are those of the subject */
const isTopology = (space: string) => /^fs(LR|average|native)/.test(space)

/** The number of vertices is enough to recognize the meshes of fsLR */
const fsLRDensities = ['32k', '59k', '164k']

/**
 * What the vertices of a surface, or of a map on it, correspond to: only files
 * with the same topology have the same vertices, e.g. "fsLR-32k". The surfaces
 * created by FreeSurfer have that of their subject, whose name must be given.
 *
 * Names of files have only one space. That of maps always tells their topology,
 * while that of surfaces can tell the space of their coordinates.
 */
export function getTopology(file: NamedFile, native: string) {
  if (!isOnSurface(file)) return
  const { space } = file
  const density = meshDensity(file)
  if (space === 'fsnative') return native
  if (space && isTopology(space)) return density ? `${space}-${density}` : space
  return density && fsLRDensities.includes(density) ? `fsLR-${density}` : native
}

/**
 * What the coordinates in mm refer to: a template, e.g. "MNI152NLin6Asym", or
 * the anatomical images of a subject, whose name must be given. Maps that are
 * only on a surface have none.
 */
export function getCoordinateSpace(file: NamedFile, native: string) {
  const { space, dataType, extension, type, subject } = file
  if (dataType === 'surface')
    // Nobody knows the coordinates of the average surfaces of a group
    return !space || space === 'T1w' || (subject && isTopology(space))
      ? native
      : space
  if (isOnSurface(file))
    // The subcortical part of CIFTI files
    return space === 'fsLR' && extension.endsWith('.nii')
      ? 'MNI152NLin6Asym'
      : undefined
  if (space && space !== 'T1w') return space
  // Images of other types are not aligned to the anatomical ones
  return space || type === 'anat' ? native : `${native}/${type}`
}
