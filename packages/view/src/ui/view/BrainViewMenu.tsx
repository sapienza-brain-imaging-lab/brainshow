import { getSurfaceTypes } from '@brainshow/data'
import {
  SurfaceTypeContext,
  useCatalog,
  useShared
} from '@brainshow/data/react'
import { Menu } from '@mantine/core'
import { IconCopy, IconDownload } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { CameraContext } from '#/react'
import {
  findViewpoint,
  getCamera,
  isFlat,
  type ShownHemisphere,
  type SliceOrientation,
  type ViewShape,
  viewpoints
} from '#/view'
import {
  Check,
  ImageMenuItems,
  type ShownList,
  useImageMenu
} from '../ImageMenuItems'

const hemispheres: ShownHemisphere[] = ['left', 'right', 'both']
const orientations: SliceOrientation[] = ['sagittal', 'coronal', 'axial']

export type BrainViewMenuProps = {
  view: ViewShape
  onChange: (view: ViewShape) => void
  onCopy: () => void
  onSave: () => void
  /** Others, at the end */
  children?: ReactNode
}

/** Items that open next to one of the menu */
export const SubMenu = ({
  label,
  disabled,
  children
}: {
  label: string
  disabled?: boolean
  children: ReactNode
}) => (
  <Menu.Sub>
    <Menu.Sub.Target>
      <Menu.Sub.Item disabled={disabled}>{label}</Menu.Sub.Item>
    </Menu.Sub.Target>
    <Menu.Sub.Dropdown mah="60vh" style={{ overflowY: 'auto' }}>
      {children}
    </Menu.Sub.Dropdown>
  </Menu.Sub>
)

/** Choices among values, in a submenu */
const Choice = <T extends string>({
  label,
  values,
  value,
  disabled,
  onChange
}: {
  label: string
  values: readonly T[]
  /** Missing if it is none of them */
  value?: T
  disabled?: boolean
  onChange: (value: T) => void
}) => (
  <SubMenu label={label} disabled={disabled}>
    {values.map((v) => (
      <Menu.Item
        key={v}
        role="menuitemradio"
        aria-checked={v === value}
        leftSection={<Check checked={v === value} />}
        onClick={() => onChange(v)}
        tt="capitalize"
      >
        {v}
      </Menu.Item>
    ))}
  </SubMenu>
)

const ImageChoice = ({ label, list }: { label: string; list: ShownList }) => (
  <SubMenu label={label} disabled={useImageMenu(list).length === 0}>
    <ImageMenuItems list={list} />
  </SubMenu>
)

/**
 * The items of both the context menu and the menu of each view: they change what
 * the view shares with others, unless it has its own providers
 */
export const BrainViewMenuItems = ({
  view,
  onChange,
  onCopy,
  onSave,
  children
}: BrainViewMenuProps) => {
  const { meshes } = useCatalog()
  const [surfaceType, setSurfaceType] = useShared(SurfaceTypeContext)
  const [camera, setCamera] = useShared(CameraContext)
  return (
    <>
      <ImageChoice
        label="Background"
        list={view.kind === 'slice' ? 'volume' : 'surface'}
      />
      <ImageChoice label="Overlays" list="overlays" />
      <ImageChoice label="Regions" list="regions" />
      <Menu.Divider />
      {view.kind === 'slice' ? (
        <Choice
          label="Slice orientation"
          values={orientations}
          value={view.orientation}
          onChange={(orientation) => onChange({ ...view, orientation })}
        />
      ) : (
        <>
          <Choice
            label="Surface type"
            values={getSurfaceTypes(meshes)}
            value={surfaceType}
            onChange={setSurfaceType}
          />
          <Choice
            label="Hemisphere"
            values={hemispheres}
            value={view.hemisphere}
            onChange={(hemisphere) => onChange({ ...view, hemisphere })}
          />
          <Choice
            label="Viewpoint"
            values={viewpoints}
            value={findViewpoint(camera)}
            // They are always seen from above
            disabled={isFlat(surfaceType)}
            onChange={(viewpoint) => setCamera(getCamera(viewpoint))}
          />
        </>
      )}
      <Menu.Divider />
      <Menu.Item leftSection={<IconCopy size={14} />} onClick={onCopy}>
        Copy image
      </Menu.Item>
      <Menu.Item leftSection={<IconDownload size={14} />} onClick={onSave}>
        Save image as…
      </Menu.Item>
      {children}
    </>
  )
}
