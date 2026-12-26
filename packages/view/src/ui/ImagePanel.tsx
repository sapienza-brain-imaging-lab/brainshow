import type {
  AtlasOptions,
  BrainImage,
  ColorOptions,
  GeometryOptions,
  MapOptions,
  OutlineMode,
  RenderOptions
} from '@brainshow/data'
import {
  Box,
  Button,
  Group,
  Popover,
  SegmentedControl,
  Slider,
  Stack,
  Switch,
  Text,
  Tooltip
} from '@mantine/core'
import { type ReactNode, useState } from 'react'
import { ColorBar } from './ColorBar'
import { ColormapPicker } from './ColormapPicker'
import { getColormapLabel, getGradient } from './colormaps'
import { FrameSelector } from './FrameSelector'
import type { Histogram } from './histogram'
import { LabelList, LabelListView, type LabelListViewProps } from './LabelList'
import { classes, Styles } from './styles'

export type ImagePanelProps<T extends RenderOptions> = {
  /** Those of the layer decide which controls are shown */
  options: T
  onChange: (options: T) => void
  /** Of the values of the image; not needed by atlases */
  histogram?: Histogram
  /** For maps: other controls, instead of the threshold on the values */
  thresholdControls?: ReactNode
  /** With them, the lowest value that is shown */
  hiddenBelow?: number
  /**
   * To choose its frame, if it is a time series, and to list its labels, if it is
   * an atlas; it must be shown elsewhere
   */
  image?: BrainImage
  /** The labels of an atlas that is not a BrainImage */
  labels?: LabelListViewProps
}

/**
 * All the settings of an image, in its layer:
 * - background: the range of an anatomical image, and its color map
 * - overlay: histogram, range, threshold, colors and opacity
 * - region: the same, and its border, if it is a map; if it is an atlas, its
 *   opacity, borders and labels
 */
export const ImagePanel = <T extends RenderOptions>({
  options,
  onChange,
  histogram,
  thresholdControls,
  hiddenBelow,
  image,
  labels
}: ImagePanelProps<T>) => {
  const change = (changes: Partial<MapOptions & AtlasOptions>) =>
    onChange({ ...options, ...changes })
  return (
    <Stack gap={8} pt={4}>
      <Styles />
      {/* The labels of an atlas are only those of its first frame */}
      {image && !options.atlas && <FrameSelector image={image} />}
      {options.atlas ? (
        <>
          <Row label="Opacity">
            <OpacitySlider opacity={options.opacity} onChange={change} />
          </Row>
          <Row label="Border">
            <OutlineControl outline={options.outline} onChange={change} />
          </Row>
          <GeometrySwitch options={options} onChange={change} />
          {image ? (
            <LabelList image={image} />
          ) : (
            labels && <LabelListView {...labels} />
          )}
        </>
      ) : options.layer === 'background' ? (
        <>
          {histogram && (
            <ColorBar
              options={options}
              onChange={change}
              histogram={histogram}
            />
          )}
          <Group gap={6} wrap="nowrap">
            <ColorButton options={options} onChange={change} />
          </Group>
        </>
      ) : (
        <>
          {thresholdControls}
          {histogram && (
            <ColorBar
              options={options}
              onChange={change}
              histogram={histogram}
              withThreshold={!thresholdControls}
              hiddenBelow={hiddenBelow}
            />
          )}
          <MapControls options={options} onChange={change} />
          {options.layer === 'region' && (
            <Row label="Border">
              <OutlineControl outline={options.outline} onChange={change} />
            </Row>
          )}
          <GeometrySwitch options={options} onChange={change} />
        </>
      )}
    </Stack>
  )
}

type Change = (changes: Partial<MapOptions & AtlasOptions>) => void

/**
 * The color map, and the opacity: either the same for all the values, or
 * growing from transparent at the minimum to opaque at the maximum
 */
const MapControls = ({
  options,
  onChange
}: {
  options: MapOptions
  onChange: Change
}) => (
  <Group gap={6} wrap="nowrap">
    <ColorButton options={options} onChange={onChange} />
    <SegmentedControl
      size="xs"
      data={[
        { value: 'flat', label: 'Flat' },
        { value: 'gradient', label: 'Gradient' }
      ]}
      value={options.alphaGradient ? 'gradient' : 'flat'}
      onChange={(value) => onChange({ alphaGradient: value === 'gradient' })}
      aria-label="Opacity"
    />
    {options.alphaGradient ? (
      <Tooltip label="Opacity: transparent at the minimum, opaque at the maximum">
        <Box className={classes.alphaRamp} aria-label="Opacity gradient" />
      </Tooltip>
    ) : (
      <OpacitySlider opacity={options.opacity} onChange={onChange} />
    )}
  </Group>
)

/** Otherwise, volumes are only shown in slices, and the others on surfaces */
const GeometrySwitch = ({
  options,
  onChange
}: {
  options: GeometryOptions
  onChange: Change
}) => (
  <Switch
    size="xs"
    label="Both in slices and on surfaces"
    checked={options.bothGeometries}
    onChange={({ currentTarget }) =>
      onChange({ bothGeometries: currentTarget.checked })
    }
  />
)

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <Group gap={6} wrap="nowrap">
    <Text size="xs" c="dimmed" w={48}>
      {label}
    </Text>
    {children}
  </Group>
)

const ColorButton = ({
  options,
  onChange
}: {
  options: ColorOptions
  onChange: Change
}) => {
  const [opened, setOpened] = useState(false)
  return (
    <Popover
      position="bottom-start"
      shadow="md"
      opened={opened}
      onChange={setOpened}
    >
      <Popover.Target>
        <Button
          size="compact-xs"
          variant="default"
          leftSection={
            <Box
              className={classes.colorChip}
              style={{ background: getGradient(options.colormap) }}
            />
          }
          onClick={() => setOpened((value) => !value)}
          aria-label={`Color: ${getColormapLabel(options.colormap)}`}
        >
          Color
        </Button>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <ColormapPicker
          value={options.colormap}
          onSelect={(colormap) => {
            onChange({ colormap })
            setOpened(false)
          }}
        />
      </Popover.Dropdown>
    </Popover>
  )
}

const OpacitySlider = ({
  opacity,
  onChange
}: {
  opacity: number
  onChange: Change
}) => (
  <Slider
    flex={1}
    size="sm"
    min={0}
    max={1}
    step={0.05}
    label={(value) => `Opacity ${Math.round(value * 100)}%`}
    value={opacity}
    onChange={(opacity) => onChange({ opacity })}
    aria-label="Opacity"
  />
)

const outlineModes: { value: OutlineMode; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'color', label: 'Region color' },
  { value: 'black', label: 'Black' }
]

/** In the color of the regions, or in black */
const OutlineControl = ({
  outline,
  onChange
}: {
  outline: OutlineMode
  onChange: Change
}) => (
  <SegmentedControl
    size="xs"
    fullWidth
    flex={1}
    data={outlineModes}
    value={outline}
    onChange={(outline) => onChange({ outline: outline as OutlineMode })}
    aria-label="Border"
  />
)
