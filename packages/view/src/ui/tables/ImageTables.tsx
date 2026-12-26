import type { BrainImage, BrainPosition, ShownImage } from '@brainshow/data'
import {
  PositionContext,
  RegionsContext,
  useShared
} from '@brainshow/data/react'
import { Tabs } from '@mantine/core'
import type { ReactNode } from 'react'
import { useNamingAtlases, useSelection } from '#/react'
import type { SelectionOptions } from '#/view'
import { AtlasMenu } from './AtlasMenu'
import { classes, Styles } from './styles'

export type ImageTableProps = {
  item: ShownImage
  /** To choose among the tables, if there are others: instead of the name */
  tabs?: ReactNode
  /** That names the places, if there is one */
  atlas?: BrainImage
  /** Other icons, to be shown with those of the table */
  tools?: ReactNode
  /** The crosshair */
  position?: BrainPosition
  /**
   * Moves the crosshair, and selects the cluster of the image that is there, or
   * its basin
   */
  onSelect: (position: BrainPosition, options: SelectionOptions) => void
  onClose: () => void
}

type CommonProps = {
  /** The table of an image: it fills its container */
  renderTable: (props: ImageTableProps) => ReactNode
  /** Moves the crosshair, and gives all that is known of its position */
  onPosition: (item: ShownImage, position: BrainPosition) => BrainPosition
  onClose: (item: ShownImage) => void
}

export type ImageTablesProps = CommonProps & {
  /** From the first one that was opened */
  items: ShownImage[]
  /** The one in front of the others */
  front: ShownImage
  onFront: (item: ShownImage) => void
}

/**
 * The tables of some images, one over the other. Those behind keep what they
 * show, as they are only hidden. They fill their container.
 */
export const ImageTables = ({
  items,
  front,
  onFront,
  ...props
}: ImageTablesProps) => {
  const [regions] = useShared(RegionsContext)
  // The same image can be both an overlay and a region
  const getKey = (item: ShownImage) =>
    `${regions.includes(item) ? 'region' : 'overlay'} ${item.id}`
  const tabs = items.length > 1 && (
    <Tabs
      value={getKey(front)}
      onChange={(value) =>
        onFront(items.find((item) => getKey(item) === value)!)
      }
      className={classes.tabs}
    >
      <Tabs.List>
        {items.map((item) => (
          <Tabs.Tab key={getKey(item)} value={getKey(item)}>
            {item.name}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs>
  )
  return (
    <div className={classes.tables}>
      <Styles />
      {items.map((item) => (
        <div
          key={getKey(item)}
          className={classes.table}
          data-hidden={item !== front || undefined}
        >
          <ImageTable item={item} tabs={tabs || undefined} {...props} />
        </div>
      ))}
    </div>
  )
}

type PositionedTableProps = CommonProps & {
  item: ShownImage
  tabs?: ReactNode
}

const ImageTable = ({
  item,
  tabs,
  renderTable,
  onPosition,
  onClose
}: PositionedTableProps) => {
  const [position] = useShared(PositionContext)
  const select = useSelection()
  const { atlases, id, image, choose } = useNamingAtlases()(item)
  return renderTable({
    item,
    tabs,
    atlas: image,
    tools: atlases.length > 0 && (
      <AtlasMenu atlases={atlases} selected={id} onSelect={choose} />
    ),
    position,
    onSelect: (received, options) =>
      select(onPosition(item, received), options, item),
    onClose: () => onClose(item)
  })
}
