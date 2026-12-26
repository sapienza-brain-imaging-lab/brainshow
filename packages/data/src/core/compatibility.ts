/** Where an image or a surface is: it is known before loading it */
export interface Coordinates {
  /** What its coordinates in mm refer to */
  readonly space?: string
  /** What its vertices correspond to: missing, or empty, for volumes */
  readonly topology?: string
}

/** Whether a surface has both the coordinates of a space and some vertices */
export const isLink = (
  fiducial: Coordinates,
  { space, topology }: Coordinates
) => fiducial.space === space && fiducial.topology === topology

/** Whether what is on some surfaces can also be found in some slices */
export const areLinked = (
  shown: Coordinates,
  fiducials: readonly Coordinates[]
) => fiducials.some((fiducial) => isLink(fiducial, shown))

/**
 * Whether an image can be in the slices of a space: also the volume of a CIFTI
 * file, and what a fiducial surface can move there from its vertices
 */
export const canShowInSlices = (
  image: Coordinates,
  space: string | undefined,
  fiducials: readonly Coordinates[]
) =>
  image.space === space ||
  (!!image.topology &&
    areLinked({ space, topology: image.topology }, fiducials))

/**
 * Whether an image can be on the surfaces with a topology: also a volume, if a
 * fiducial surface tells where the vertices are in its space
 */
export const canShowOnSurface = (
  image: Coordinates,
  topology: string | undefined,
  fiducials: readonly Coordinates[]
) =>
  image.topology
    ? image.topology === topology
    : areLinked({ space: image.space, topology }, fiducials)
