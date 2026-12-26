import {
  type Catalog,
  canShowInSlices,
  canShowOnSurface,
  findSurface,
  type ShownImage
} from '@brainshow/data'
import {
  OverlaysContext,
  RegionsContext,
  SurfaceContext,
  SurfaceTypeContext,
  useCatalog,
  useQueries,
  useShared,
  VolumeContext
} from '@brainshow/data/react'
import { ActionIcon, Box, Group, Menu, Text } from '@mantine/core'
import { IconDots } from '@tabler/icons-react'
import { type ReactNode, useRef, useState } from 'react'
import { Brainshow } from '#/react'
import {
  type BrainSelectionProps,
  type BrainshowPanelController,
  getViewMode,
  type ViewShape
} from '#/view'
import { saveFile } from '../saveFile'
import { ImageInitializers } from '../useInitializedImage'
import { BrainViewMenuItems, type BrainViewMenuProps } from './BrainViewMenu'
import { copyPicture } from './picture'
import { classes, Styles } from './styles'
import { ViewPlaceholder } from './ViewPlaceholder'

type SelectionArguments = Parameters<
  NonNullable<BrainSelectionProps['onSelect']>
>

export type BrainViewProps = {
  view: ViewShape
  /** The user chose another slice or hemisphere */
  onChange: (view: ViewShape) => void
  /**
   * For a click with Ctrl or Cmd. If nothing could be selected, it returns the
   * reason, to be shown
   */
  onSelect?: (...selection: SelectionArguments) => string | undefined
  /** Other items of its menu */
  menuItems?: ReactNode
}

/**
 * A surface or a slice with what the nearest contexts tell, a caption, and a menu
 * to change it, also opened by a right click. It fills its container.
 */
export const BrainView = ({
  view,
  onChange,
  onSelect,
  menuItems
}: BrainViewProps) => {
  const catalog = useCatalog()
  const [background] = useShared(
    view.kind === 'slice' ? VolumeContext : SurfaceContext
  )
  const [overlays] = useShared(OverlaysContext)
  const [regions] = useShared(RegionsContext)
  const [surfaceType] = useShared(SurfaceTypeContext)
  const shown = useShownItems([...overlays, ...regions], view, catalog)
  // Not the viewpoint, which changes while the surface is rotated
  const description =
    view.kind === 'surface'
      ? `${view.hemisphere} · ${surfaceType}`
      : view.orientation
  const mesh =
    view.kind === 'surface'
      ? findSurface(
          catalog.meshes,
          surfaceType,
          view.hemisphere === 'right' ? 'R' : 'L'
        )
      : undefined
  const owner = mesh && catalog.getOwner?.(mesh)
  const panelRef = useRef<BrainshowPanelController>(null)
  const [failure, setFailure] = useState<string>()
  /** The picture is only drawn when needed */
  const withPicture = (
    action: (picture: Promise<Blob>) => Promise<void>,
    message: string
  ) => {
    setFailure(undefined)
    if (!panelRef.current) return
    action(panelRef.current.getPicture()).catch((error) => {
      console.error(error)
      setFailure(message)
    })
  }
  const fileName = [
    background?.name ?? '',
    ...shown.map(({ name }) => name),
    description
  ]
    .join(' ')
    .replace(/[^\w-]+/g, '_')
  const items = {
    view,
    onChange,
    onCopy: () => withPicture(copyPicture, 'The image could not be copied'),
    onSave: () =>
      withPicture(
        (picture) => saveFile(picture, `${fileName}.png`, 'image/png'),
        'The image could not be saved'
      ),
    children: menuItems
  }
  return (
    <Menu shadow="md" width={220} position="bottom-start">
      <Menu.ContextMenu>
        <Box className={classes.view}>
          <Styles />
          <ImageInitializers items={background ? [background] : []} />
          <ImageInitializers items={overlays} />
          <ImageInitializers items={regions} />
          <Brainshow
            view={getViewMode(view)}
            panelRef={panelRef}
            onSelect={
              onSelect && ((...selection) => setFailure(onSelect(...selection)))
            }
            padding={0}
            placeholder={<ViewPlaceholder view={view} />}
          />
          <Group className={classes.caption} gap={6}>
            <Text size="xs" tt="capitalize">
              {description}
            </Text>
            {owner && <Text size="xs">of {owner}</Text>}
            <Text size="xs">· {background?.name ?? 'No background'}</Text>
            {shown.length > 0 && (
              <Text size="xs" c="dimmed">
                {shown.map(({ name }) => name).join(', ')}
              </Text>
            )}
            {failure && (
              <Text size="xs" c="red">
                {failure}
              </Text>
            )}
          </Group>
        </Box>
      </Menu.ContextMenu>
      <Menu.Dropdown>
        <BrainViewMenuItems {...items} />
      </Menu.Dropdown>
      <ViewButton {...items} />
    </Menu>
  )
}

/** Images can also be hidden where they are not defined, by their options */
const useShownItems = (
  items: ShownImage[],
  { kind }: ViewShape,
  catalog: Catalog
) => {
  const visible = items.filter((item) => item.visible)
  const results = useQueries(visible.map(({ image }) => image))
  return visible.filter(({ image }, i) => {
    const data = results[i]?.data
    const render = data?.render
    const bothGeometries =
      !!render && render.layer !== 'background' && render.bothGeometries
    // Only some CIFTI files also have a volume
    if (kind === 'slice' && !bothGeometries && data) return !!data.volume
    const links = bothGeometries
      ? catalog.fiducials.map(({ file }) => file)
      : []
    return kind === 'slice'
      ? canShowInSlices(image.file, catalog.space, links)
      : canShowOnSurface(image.file, catalog.topology, links)
  })
}

/** The same menu, for those who do not use right clicks */
const ViewButton = (props: BrainViewMenuProps) => (
  <Menu shadow="md" width={220} position="bottom-end">
    <Menu.Target>
      <ActionIcon
        className={classes.menuButton}
        variant="default"
        size="sm"
        aria-label="View options"
      >
        <IconDots size={16} />
      </ActionIcon>
    </Menu.Target>
    <Menu.Dropdown>
      <BrainViewMenuItems {...props} />
    </Menu.Dropdown>
  </Menu>
)
