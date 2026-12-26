import type { BrainImage, BrainMesh } from '@brainshow/data'
import { useProgress } from '@brainshow/data/react'
import { Loader, Progress, Stack, Text } from '@mantine/core'

export type LoadingStatusProps = {
  /** They are not loaded by this component */
  images?: readonly (BrainImage | BrainMesh)[]
}

const inMegabytes = (bytes: number) => (bytes / 1e6).toFixed(1)

/** How much has been loaded: to be used as the placeholder of a viewer */
export const LoadingStatus = ({ images = [] }: LoadingStatusProps) => {
  const { phase, received, total } = useProgress(images)
  if (phase === 'error') return null
  const isDownloading = phase === 'downloading' && received > 0
  return (
    <Stack align="center" gap="xs" w={180}>
      {isDownloading && total ? (
        <Progress
          aria-label="Loading"
          w="100%"
          size="sm"
          value={(100 * received) / total}
          transitionDuration={100}
        />
      ) : (
        <Loader size="sm" />
      )}
      <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
        {isDownloading
          ? `${inMegabytes(received)}${total ? ` of ${inMegabytes(total)}` : ''} MB`
          : phase === 'processing'
            ? 'Preparing the images…'
            : 'Loading…'}
      </Text>
    </Stack>
  )
}
