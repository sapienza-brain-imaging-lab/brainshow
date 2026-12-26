import { useProgress } from '@brainshow/data/react'
import { Text } from '@mantine/core'
import { useShownData } from '#/react'
import { getViewMode, type ViewShape } from '#/view'
import { LoadingStatus } from '../LoadingStatus'

/** Instead of a view, until there is something to show */
export const ViewPlaceholder = ({ view }: { view: ViewShape }) => {
  const { images, meshes } = useShownData(getViewMode(view))
  const needed = view.kind === 'surface' ? meshes : images
  const { phase } = useProgress(needed)
  if (needed.length > 0 && phase !== 'done' && phase !== 'error')
    return <LoadingStatus images={needed} />
  return (
    <Text size="sm" c="dimmed">
      {phase === 'error'
        ? 'Loading failed'
        : view.kind === 'surface'
          ? 'No surface to show'
          : 'No volume to show'}
    </Text>
  )
}
