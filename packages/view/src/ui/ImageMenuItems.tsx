import {
  type BrainImage,
  type CatalogImage,
  getImageId,
  getImageMenu,
  type ImageKind,
  isAtlas,
  type LayerKind,
  showImage
} from '@brainshow/data'
import {
  OverlaysContext,
  RegionsContext,
  SurfaceContext,
  useCatalog,
  useShared,
  VolumeContext
} from '@brainshow/data/react'
import { Menu } from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { Fragment } from 'react'

type Background = 'volume' | 'surface'
type Maps = 'overlays' | 'regions'
export type ShownList = Background | Maps

export const backgroundContexts = {
  volume: VolumeContext,
  surface: SurfaceContext
}
export const mapContexts = {
  overlays: OverlaysContext,
  regions: RegionsContext
}

const kinds: Record<ShownList, ImageKind> = {
  volume: 'volumes',
  surface: 'surfaces',
  overlays: 'maps',
  regions: 'maps'
}

const layers: Record<ShownList, LayerKind> = {
  volume: 'background',
  surface: 'background',
  overlays: 'overlay',
  regions: 'region'
}

const canBeOverlay = (image: BrainImage) => !isAtlas(image)

/** What can be shown, by collection */
export const useImageMenu = (list: ShownList) => {
  const catalog = useCatalog()
  const { images, isListed = () => true } = catalog
  const layer = layers[list]
  return getImageMenu(
    { ...catalog, images: images.filter((entry) => isListed(entry, layer)) },
    kinds[list],
    list === 'overlays' ? canBeOverlay : undefined
  )
}

export const Check = ({ checked }: { checked: boolean }) => (
  <IconCheck size={14} visibility={checked ? 'visible' : 'hidden'} />
)

/** The same in the sidebar and in the menu of each view */
export const ImageMenuItems = ({ list }: { list: ShownList }) =>
  list === 'volume' || list === 'surface' ? (
    <BackgroundItems list={list} />
  ) : (
    <MapItems list={list} />
  )

const BackgroundItems = ({ list }: { list: Background }) => {
  const [background, setBackground] = useShared(backgroundContexts[list])
  return (
    <Items
      list={list}
      selected={background ? [background.id] : []}
      onClick={(entry) => setBackground(showImage(entry, 'background'))}
    />
  )
}

/** Adds an image, on top of the others, or removes it */
const MapItems = ({ list }: { list: Maps }) => {
  const [items, setItems] = useShared(mapContexts[list])
  const layer = layers[list]
  const toggle = (entry: CatalogImage) => {
    const others = items.filter(({ id }) => id !== getImageId(entry.image))
    setItems(
      others.length < items.length
        ? others
        : [showImage(entry, layer), ...items]
    )
  }
  return (
    <Items
      list={list}
      selected={items.map(({ id }) => id)}
      isMultiple
      onClick={toggle}
    />
  )
}

type ItemsProps = {
  list: ShownList
  /** Their IDs */
  selected: string[]
  isMultiple?: boolean
  onClick: (entry: CatalogImage) => void
}

const Items = ({ list, selected, isMultiple, onClick }: ItemsProps) =>
  useImageMenu(list).map(({ name, images }, i) => (
    <Fragment key={name}>
      {i > 0 && <Menu.Divider />}
      <Menu.Label>{name}</Menu.Label>
      {images.map((entry) => {
        const id = getImageId(entry.image)
        const isSelected = selected.includes(id)
        return (
          <Menu.Item
            key={id}
            role={isMultiple ? 'menuitemcheckbox' : 'menuitemradio'}
            aria-checked={isSelected}
            leftSection={<Check checked={isSelected} />}
            // It stays open only when something is removed
            closeMenuOnClick={!isMultiple || !isSelected}
            onClick={() => onClick(entry)}
          >
            {entry.name}
          </Menu.Item>
        )
      })}
    </Fragment>
  ))
