import type {
  BrainImage,
  BrainLocation,
  BrainMesh,
  Hemisphere
} from '@brainshow/data'
import { useBrainshowClient, useQueries } from '@brainshow/data/react'
import {
  type BrainshowCanvasProps,
  BrainshowPanel,
  BrainViewMode,
  useBrainshowPanel,
  useSharedPosition
} from '@brainshow/view'
import { LoadingStatus } from '@brainshow/view/ui'
import { Center, Group, SegmentedControl, Stack, Text } from '@mantine/core'
import { useEffect, useMemo, useState } from 'react'
import {
  getScansToShow,
  isSurfaceMask,
  openScanImage,
  openScanMesh,
  type Scan
} from '../../client'

export type ScanPreviewProps = BrainshowCanvasProps & {
  scan?: Scan
}

const views = {
  Both: BrainViewMode.Mesh,
  Left: BrainViewMode.LeftMesh,
  Right: BrainViewMode.RightMesh
}
type View = keyof typeof views

/**
 * Shows a scan with brainshow. The points of another one have no meaning: each
 * should have its own PositionContext
 */
export const ScanPreview = ({ scan, ...canvasProps }: ScanPreviewProps) => {
  const client = useBrainshowClient()
  // Regions are often hidden in a sulcus
  const isRegion = !!scan && isSurfaceMask(scan)
  const [inflated, setInflated] = useState(isRegion)
  const [selectedView, setView] = useState<View>()

  const images = useMemo(
    () => (scan?.dataType === 'image' ? [openScanImage(client, scan)] : []),
    [client, scan]
  )
  const meshes = useMemo(
    () =>
      getScansToShow(scan)
        .filter(({ dataType }) => dataType === 'surface')
        .map((surface) => openScanMesh(client, surface, { inflated })),
    [client, scan, inflated]
  )
  const props = {
    ...useSharedPosition(),
    images,
    placeholder: <LoadingStatus images={[...images, ...meshes]} />,
    ...canvasProps
  }
  const problem = useProblem(images, meshes)
  const directions = useDirections(images, meshes, isRegion)

  if (problem)
    return (
      <Center w={props.width} h={props.height} p="md">
        <Text c="dimmed">{problem}</Text>
      </Center>
    )
  if (meshes.length === 0) return <BrainshowPanel {...props} />

  const defaultView =
    directions.L && !directions.R
      ? 'Left'
      : directions.R && !directions.L
        ? 'Right'
        : 'Both'
  const view = meshes.length > 1 ? (selectedView ?? defaultView) : undefined
  const direction =
    view === 'Left'
      ? directions.L
      : view === 'Right'
        ? directions.R
        : view === 'Both'
          ? undefined
          : (directions.L ?? directions.R)
  return (
    <Stack gap="xs">
      <Group gap="xs">
        {view && (
          <SegmentedControl
            aria-label="Hemisphere"
            size="xs"
            data={Object.keys(views)}
            value={view}
            onChange={(value) => setView(value as View)}
          />
        )}
        {scan?.dataType === 'image' && (
          <SegmentedControl
            aria-label="Surface"
            size="xs"
            data={['Folded', 'Inflated']}
            value={inflated ? 'Inflated' : 'Folded'}
            onChange={(value) => setInflated(value === 'Inflated')}
          />
        )}
      </Group>
      <BrainshowPanel meshes={meshes} view={view && views[view]} {...props}>
        <Camera direction={direction} />
      </BrainshowPanel>
    </Stack>
  )
}

/** Turns the surface so that a region can be seen */
const Camera = ({ direction }: { direction?: BrainLocation }) => {
  const { panel } = useBrainshowPanel()
  const key = direction?.map((value) => value.toFixed(3)).join()
  useEffect(() => {
    if (key) panel.lookFrom(key.split(',').map(Number) as BrainLocation)
  }, [panel, key])
  return null
}

/** For each hemisphere with a region, the direction that the region faces */
function useDirections(
  images: BrainImage[],
  meshes: BrainMesh[],
  enabled: boolean
) {
  const image = useQueries(images)[0]?.data
  const meshResults = useQueries(meshes)
  const directions: Partial<Record<Hemisphere, BrainLocation>> = {}
  if (!enabled || !image) return directions
  for (const { data: mesh } of meshResults) {
    const values = mesh && image.surface[mesh.hemisphere]?.data.values
    if (!values) continue
    // Outside of the mask, values are zero or missing
    directions[mesh.hemisphere] = mesh.getFacingDirection(
      (vertex) => values[vertex]! > 0
    )
  }
  return directions
}

/** Why the scan cannot be shown: otherwise, it would seem to load forever */
function useProblem(images: BrainImage[], meshes: BrainMesh[]) {
  const imageResults = useQueries(images)
  const meshResults = useQueries(meshes)
  const failed = [...imageResults, ...meshResults].find(({ error }) => error)
  if (failed) {
    const error: unknown = failed.error
    return `This file cannot be shown: ${error instanceof Error ? error.message : error}`
  }
  const image = imageResults[0]?.data
  if (meshes.length === 0 && image && !image.volume)
    return 'This image is defined on the cortical surface, but the subject has no midthickness surface in the same space.'
}
