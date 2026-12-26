import {
  type BrainImage,
  findCatalogImage,
  getImageId,
  getImageMenu,
  type ImageMenu,
  isAtlas,
  isOnSurface,
  type ShownImage
} from '@brainshow/data'
import { useCatalog, useShared } from '@brainshow/data/react'
import { NamingAtlasContext } from '../components/contexts'

/** The atlas that names the places of some images, and how to choose it */
export type NamingAtlas = {
  atlases: ImageMenu
  id?: string
  /** That of the catalog, which is never shown: its options do not change */
  image?: BrainImage
  /** Null if places are not to be named */
  choose: (id: string | null) => void
}

/**
 * There is one for all the images on surfaces, and one for all the others: that of
 * the nearest NamingAtlasContext or, until the user chooses it, that of the catalog
 */
export function useNamingAtlases() {
  const catalog = useCatalog()
  const [chosen, setChosen] = useShared(NamingAtlasContext)
  const getAtlas = (areOnSurface: boolean): NamingAtlas => {
    const key = areOnSurface ? 'surface' : 'volume'
    const atlases = getImageMenu(
      catalog,
      'maps',
      (image) => isAtlas(image) && isOnSurface(image) === areOnSurface
    )
    const first = atlases
      .flatMap(({ images }) => images)
      .find(({ image }) => catalog.isNaming?.(image))
    const choice = chosen[key]
    const id =
      choice === undefined
        ? first && getImageId(first.image)
        : (choice ?? undefined)
    return {
      atlases,
      id,
      image: findCatalogImage(catalog, 'maps', id)?.image,
      choose: (id) => setChosen((chosen) => ({ ...chosen, [key]: id }))
    }
  }
  return ({ image }: ShownImage) => getAtlas(isOnSurface(image))
}
