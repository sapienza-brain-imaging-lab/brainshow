import type { Coordinates } from '#/core'
import type { BrainImage, LayerKind, MapOptions } from '#/images'
import { type BrainMesh, type BrainPosition, completePosition } from '#/meshes'

/** The data from which a map was computed, e.g. those of a statistical model */
export type ImageSource = {
  /** For the app, e.g. that of the model */
  id: string
  /** The same object for all the maps of a model: it is never shown */
  image: BrainImage
  name: string
}

/** An image that can be shown, as it is listed in the menus */
export type CatalogImage = {
  /** It is never shown: its clones are, each with its own options */
  image: BrainImage
  /** Unique among those of its collection */
  name: string
  /** Those that are listed together, e.g. the program that created them */
  collection: string
  /** The surfaces that tell where its vertices are, if any */
  meshes: BrainMesh[]
  /** Only for maps, if it is available */
  source?: ImageSource
}

/**
 * What can be shown together: volumes with the coordinates of a space, which is
 * missing if there are none, and maps on surfaces with a topology, which is
 * missing if nothing is on a surface. The app chooses them.
 */
export type Catalog = Coordinates & {
  /** In the order of the menus */
  images: CatalogImage[]
  /** The surfaces to be shown, of either hemisphere */
  meshes: BrainMesh[]
  /** The midthickness surfaces, which tell where vertices are in each space */
  fiducials: BrainMesh[]
  /**
   * Whether it is in the menu of a layer now: it can be found anyway. Default: all
   * of them
   */
  isListed?: (entry: CatalogImage, layer: LayerKind) => boolean
  /** Whose surface it is, if it is not of whom is shown */
  getOwner?: (mesh: BrainMesh) => string | undefined
  /** Whether an atlas names the places, unless the user chooses another one */
  isNaming?: (atlas: BrainImage) => boolean
  /**
   * With which threshold a map is shown at first, if it was not given one. It is
   * called after loading it, when its metadata are known.
   */
  getThreshold?: (map: BrainImage) => MapOptions['threshold'] | undefined
}

/** Backgrounds of slices and surfaces, or what is shown on top of both */
export type ImageKind = 'volumes' | 'surfaces' | 'maps'

/** The same after opening it again, also in another window */
export const getImageId = ({ file }: BrainImage) => file.url

export const isOnSurface = ({ file }: BrainImage) => file.topology !== ''

export const isAtlas = ({ firstRender }: BrainImage) => !!firstRender?.atlas

function getKind({ image }: CatalogImage): ImageKind {
  const { layer = 'background' } = image.firstRender ?? {}
  if (layer !== 'background') return 'maps'
  return isOnSurface(image) ? 'surfaces' : 'volumes'
}

/** Images by collection, for a menu */
export function getImageMenu(
  { images }: Catalog,
  kind: ImageKind,
  accepts: (image: BrainImage) => boolean = () => true
) {
  const listed = images.filter(
    (entry) => getKind(entry) === kind && accepts(entry.image)
  )
  const collections = new Set(listed.map(({ collection }) => collection))
  return [...collections].map((name) => ({
    name,
    images: listed.filter(({ collection }) => collection === name)
  }))
}

export type ImageMenu = ReturnType<typeof getImageMenu>

export const findCatalogImage = (
  { images }: Catalog,
  kind: ImageKind,
  id?: string
) =>
  images.find(
    (entry) => getImageId(entry.image) === id && getKind(entry) === kind
  )

/** The image with a name, e.g. of another subject, whose files have other IDs */
export const findImageByName = (
  catalog: Catalog,
  kind: ImageKind,
  { collection, name }: Pick<CatalogImage, 'collection' | 'name'>
) =>
  getImageMenu(catalog, kind)
    .find((menu) => menu.name === collection)
    ?.images.find((entry) => entry.name === name)

/** All that is known of a position, by the surfaces that have been loaded */
export const locate = ({ fiducials }: Catalog, position: BrainPosition) =>
  completePosition(
    position,
    fiducials.map((mesh) => mesh.getData()).filter((mesh) => !!mesh)
  )
