import type { BrainImage, BrainPosition, ShownImage } from '@brainshow/data'
import { PositionContext, useShared } from '@brainshow/data/react'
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

/** What is shown of an image: its table, or something else of the same size */
export type ImageTab = {
  /** Unique among the tabs */
  key: string
  name: string
  item: ShownImage
  /** It fills its container */
  render: (props: ImageTableProps) => ReactNode
}

type CommonProps<T extends ImageTab> = {
  /** Moves the crosshair, and gives all that is known of its position */
  onPosition: (tab: T, position: BrainPosition) => BrainPosition
  /** Called with the ID of the region that has just been selected */
  onSelected?: (region: string) => void
  onClose: (tab: T) => void
}

export type ImageTablesProps<T extends ImageTab> = CommonProps<T> & {
  /** From the first one that was opened */
  tables: T[]
  /** The one in front of the others */
  front: T
  onFront: (tab: T) => void
}

/**
 * The tables of some images, one over the other. Those behind keep what they
 * show, as they are only hidden. They fill their container.
 */
export const ImageTables = <T extends ImageTab>({
  tables,
  front,
  onFront,
  ...props
}: ImageTablesProps<T>) => {
  const tabs = tables.length > 1 && (
    <Tabs
      value={front.key}
      onChange={(value) => onFront(tables.find(({ key }) => key === value)!)}
      className={classes.tabs}
    >
      <Tabs.List>
        {tables.map(({ key, name }) => (
          <Tabs.Tab key={key} value={key}>
            {name}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs>
  )
  return (
    <div className={classes.tables}>
      <Styles />
      {tables.map((table) => (
        <div
          key={table.key}
          className={classes.table}
          data-hidden={table.key !== front.key || undefined}
        >
          <ImageTable table={table} tabs={tabs || undefined} {...props} />
        </div>
      ))}
    </div>
  )
}

type PositionedTableProps<T extends ImageTab> = CommonProps<T> & {
  table: T
  tabs?: ReactNode
}

const ImageTable = <T extends ImageTab>({
  table,
  tabs,
  onPosition,
  onSelected,
  onClose
}: PositionedTableProps<T>) => {
  const { item, render } = table
  const [position] = useShared(PositionContext)
  const select = useSelection(onSelected)
  const { atlases, id, image, choose } = useNamingAtlases()(item)
  return render({
    item,
    tabs,
    atlas: image,
    tools: atlases.length > 0 && (
      <AtlasMenu atlases={atlases} selected={id} onSelect={choose} />
    ),
    position,
    onSelect: (received, options) =>
      select(onPosition(table, received), options, item),
    onClose: () => onClose(table)
  })
}
