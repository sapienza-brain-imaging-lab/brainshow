import type {
  BrainImageData,
  BrainRegion,
  MapOptions,
  ShownImage
} from '@brainshow/data'
import { Button, Center, Stack, Text } from '@mantine/core'
import { IconDeviceFloppy } from '@tabler/icons-react'
import { type ReactNode, useMemo } from 'react'
import { ImagePanel } from '../ImagePanel'
import { LoadingStatus } from '../LoadingStatus'
import { useFileSaver } from '../useFileSaver'
import { getHistogram } from '../histogram'
import { useInitializedImage } from '../useInitializedImage'
import { BasinControls } from './BasinControls'

/**
 * For time series, it is that of the first frame; only that of regions follows
 * the changes of the values, which are always in the same arrays
 */
function useHistogram(data?: BrainImageData, isRegion = false) {
  const version = isRegion ? data : undefined
  const volume = data?.volume?.data.values
  const left = data?.surface.L?.data.values
  const right = data?.surface.R?.data.values
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  return useMemo(
    () => data && getHistogram(data),
    [volume, left, right, version]
  )
}

/** Whatever its unit in the options; the volume and the surfaces can differ */
const getHeightThreshold = ({ volume, surface }: BrainImageData) =>
  Math.min(
    ...[volume, surface.L, surface.R].flatMap(
      (map) => map?.heightThreshold ?? []
    )
  )

type SaveButtonProps = { item: ShownImage; region: BrainRegion }

const SaveButton = ({ item: { name, image }, region }: SaveButtonProps) => {
  const { save, isSaving, error } = useFileSaver()
  return (
    <>
      <Button
        size="compact-xs"
        variant="default"
        leftSection={<IconDeviceFloppy size={14} />}
        style={{ alignSelf: 'flex-start' }}
        loading={isSaving}
        onClick={() => save(() => region.export(name, image), `${name}_mask`)}
      >
        Save as a file
      </Button>
      {error}
    </>
  )
}

export type ThresholdControlsProps = {
  item: ShownImage
  threshold: MapOptions['threshold']
  onChange: (threshold: MapOptions['threshold']) => void
  /** Other icons, to be shown with those of the controls */
  tools?: ReactNode
}

export type ImageSettingsOptions = {
  /**
   * Called for each overlay and region, after loading it: the controls to be
   * shown instead of the threshold on the values, if any
   */
  renderThreshold?: (props: ThresholdControlsProps) => ReactNode
}

export type ImageSettingsProps = ImageSettingsOptions & {
  item: ShownImage
  onChange: (item: ShownImage) => void
}

/** Loads an image, and gives all the settings of its layer */
export const ImageSettings = ({
  item,
  onChange,
  renderThreshold
}: ImageSettingsProps) => {
  const { image, meshes, region } = item
  const { data, hasMaps, error } = useInitializedImage(item)
  const histogram = useHistogram(
    data?.render.atlas ? undefined : data,
    !!region
  )
  if (error)
    return (
      <Text size="xs" c="red">
        This file cannot be shown: {error.message}
      </Text>
    )
  if (!hasMaps && image.getData())
    return (
      <Text size="xs" c="dimmed">
        {meshes.length === 0
          ? 'There is no midthickness surface in the same space.'
          : 'It has another number of vertices than the surface.'}
      </Text>
    )
  if (!data)
    return (
      <Center>
        <LoadingStatus images={[image, ...meshes]} />
      </Center>
    )
  const { render, setRenderOptions } = data
  const renderBasinControls = (isIcon: boolean) =>
    // Only overlays can be selected from
    render.layer === 'overlay' && (
      <BasinControls
        filters={item.basinFilters}
        onChange={(basinFilters) => onChange({ ...item, basinFilters })}
        isIcon={isIcon}
      />
    )
  const thresholdControls =
    'threshold' in render &&
    renderThreshold?.({
      item,
      threshold: render.threshold,
      onChange: (threshold) => setRenderOptions({ ...render, threshold }),
      tools: renderBasinControls(true)
    })
  return (
    <Stack gap={8}>
      <ImagePanel
        image={image}
        options={render}
        onChange={setRenderOptions}
        histogram={histogram}
        hiddenBelow={getHeightThreshold(data)}
        thresholdControls={thresholdControls}
      />
      {!thresholdControls && renderBasinControls(false)}
      {region && <SaveButton item={item} region={region} />}
    </Stack>
  )
}
