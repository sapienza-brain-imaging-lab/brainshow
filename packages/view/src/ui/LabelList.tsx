import type {
  BrainImage,
  BrainImageData,
  BrainLocation,
  Color,
  Label
} from '@brainshow/data'
import { getPointPosition, locate } from '@brainshow/data'
import {
  PositionContext,
  useCachedResult,
  useCatalog
} from '@brainshow/data/react'
import {
  Button,
  Checkbox,
  ColorPicker,
  ColorSwatch,
  Group,
  Popover,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Title
} from '@mantine/core'
import { useContext, useState } from 'react'
import { solidColors } from './colormaps'

export type LabelListProps = {
  /** An image shown elsewhere in the page: this component does not load it */
  image: BrainImage
  /** Maximum height of the list */
  height?: number
}

/**
 * Labels that are present in an image, with their colors: allows choosing the
 * ones to be shown, and changing their colors. Showing only one label also
 * moves the slices to it. Nothing is rendered for images without labels.
 */
export const LabelList = ({ image, height }: LabelListProps) => {
  const data = useCachedResult(image)
  const position = useContext(PositionContext)
  const catalog = useCatalog()
  const colormap = data?.colormapLabel
  if (!colormap || colormap.labels.length === 0) return null

  const show = (visibleLabels: number[]) =>
    data.setRenderOptions((options) =>
      options.atlas ? { ...options, visibleLabels } : options
    )
  const present = getPresentLabels(data)
  const labels = colormap.labels.filter(({ index }) => present.has(index))
  return (
    <LabelListView
      labels={labels}
      height={height}
      onShow={(indexes) => show([...indexes])}
      onColorChange={(index, color) => colormap.setLabelColor(index, color)}
      onShowOnly={({ index }) => {
        show([index])
        const center = findCenter(data, index)
        if (center)
          position.set(
            locate(catalog, getPointPosition(data.file.space, center))
          )
      }}
    />
  )
}

export type LabelListViewProps = {
  labels: Label[]
  /** Only these labels are shown */
  onShow: (indexes: Set<number>) => void
  onColorChange: (index: number, color: Color) => void
  /** Only shows a label; it may also move the slices to it */
  onShowOnly?: (label: Label) => void
  /** Maximum height of the list */
  height?: number
}

/** The list of labels, for labels that are not those of a BrainImage */
export const LabelListView = ({
  labels,
  onShow,
  onColorChange,
  onShowOnly = ({ index }) => onShow(new Set([index])),
  height = 260
}: LabelListViewProps) => {
  const [filter, setFilter] = useState('')
  if (labels.length === 0) return null

  const text = filter.trim().toLowerCase()
  const listed = labels.filter(({ name }) => name.toLowerCase().includes(text))
  const visible = labels.filter((label) => label.visible)

  const change = (changed: Label[], show: boolean) => {
    const indexes = new Set(visible.map(({ index }) => index))
    for (const { index } of changed)
      if (show) indexes.add(index)
      else indexes.delete(index)
    onShow(indexes)
  }

  return (
    <Stack component="section" gap="xs">
      <Group justify="space-between" wrap="nowrap">
        <Title order={3} size="h6">
          Labels{' '}
          <Text span size="xs" c="dimmed">
            {visible.length} of {labels.length}
          </Text>
        </Title>
        <Button.Group>
          <Button
            variant="default"
            size="compact-xs"
            disabled={listed.every((label) => label.visible)}
            onClick={() => change(listed, true)}
          >
            Show all
          </Button>
          <Button
            variant="default"
            size="compact-xs"
            disabled={!listed.some((label) => label.visible)}
            onClick={() => change(listed, false)}
          >
            Hide all
          </Button>
        </Button.Group>
      </Group>
      {labels.length > 10 && (
        <TextInput
          size="xs"
          placeholder="Search labels"
          aria-label="Search labels"
          value={filter}
          onChange={(event) => setFilter(event.currentTarget.value)}
        />
      )}
      <ScrollArea.Autosize mah={height} type="auto" offsetScrollbars>
        <Stack gap={4}>
          {listed.map((label) => (
            <Group key={label.index} gap="xs" wrap="nowrap">
              <Checkbox
                size="xs"
                checked={label.visible}
                onChange={(event) =>
                  change([label], event.currentTarget.checked)
                }
                aria-label={`Show ${label.name}`}
              />
              <LabelColor
                label={label}
                onChange={(color) => onColorChange(label.index, color)}
              />
              <Text
                size="xs"
                flex={1}
                c={label.visible ? undefined : 'dimmed'}
                style={{ overflowWrap: 'anywhere' }}
              >
                {label.name}
              </Text>
              <Button
                variant="subtle"
                size="compact-xs"
                aria-label={`Show only ${label.name}`}
                onClick={() => onShowOnly(label)}
              >
                Only
              </Button>
            </Group>
          ))}
          {listed.length === 0 && (
            <Text size="sm" c="dimmed">
              No labels found
            </Text>
          )}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  )
}

const toHex = ({ r, g, b }: Color) =>
  `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`

const fromHex = (hex: string, a: number): Color => {
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(hex.slice(i, i + 2), 16)
  )
  return { r: r!, g: g!, b: b!, a }
}

/** The color of a label, that changes it when clicked */
const LabelColor = ({
  label,
  onChange
}: {
  label: Label
  onChange: (color: Color) => void
}) => {
  const [value, setValue] = useState(toHex(label.color))
  return (
    <Popover
      position="right"
      shadow="md"
      withArrow
      onOpen={() => setValue(toHex(label.color))}
    >
      <Popover.Target>
        <ColorSwatch
          component="button"
          type="button"
          size={14}
          radius={3}
          color={toHex(label.color)}
          style={{ flexShrink: 0, cursor: 'pointer', border: 0 }}
          aria-label={`Color of ${label.name}`}
        />
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <ColorPicker
          size="xs"
          format="hex"
          value={value}
          onChange={setValue}
          onChangeEnd={(hex) => onChange(fromHex(hex, label.color.a))}
          swatches={solidColors}
          swatchesPerRow={9}
        />
      </Popover.Dropdown>
    </Popover>
  )
}

/**
 * The voxel of a label that is closest to its center of mass, in mm: the
 * center itself can be outside of the label, when this is curved or bilateral
 */
function findCenter(
  { volume }: BrainImageData,
  label: number
): BrainLocation | undefined {
  if (!volume) return
  const { data } = volume
  const { values } = data
  const [nx, ny] = data.dimensions
  const toMm = (voxel: number) =>
    data.vox2mm([
      voxel % nx,
      Math.floor(voxel / nx) % ny,
      Math.floor(voxel / (nx * ny))
    ])

  const points: BrainLocation[] = []
  const center: BrainLocation = [0, 0, 0]
  for (let voxel = 0; voxel < values.length; voxel++)
    if (values[voxel] === label) {
      const point = toMm(voxel)
      points.push(point)
      for (let i = 0; i < 3; i++) center[i]! += point[i]!
    }

  let closest: BrainLocation | undefined
  let minimum = Infinity
  for (const point of points) {
    const distance = Math.hypot(
      ...point.map((value, i) => value - center[i]! / points.length)
    )
    if (distance < minimum) {
      minimum = distance
      closest = point
    }
  }
  return closest
}

/** Tables often define many more labels than the ones used by an image */
function getPresentLabels({ volume, surface }: BrainImageData) {
  const present = new Set<number>()
  for (const map of [volume, surface.L, surface.R])
    if (map) for (const value of getValues(map.data.values)) present.add(value)
  return present
}

const cache = new WeakMap<object, Set<number>>()

function getValues(values: ArrayLike<number>) {
  let unique = cache.get(values)
  if (!unique) {
    unique = new Set<number>()
    let previous = Number.NaN
    for (let i = 0; i < values.length; i++) {
      const value = values[i]!
      if (value === previous) continue
      previous = value
      if (Number.isFinite(value)) unique.add(Math.round(value))
    }
    cache.set(values, unique)
  }
  return unique
}
