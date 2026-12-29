import { useRecords } from '@brainshow/bids/client'
import { Button } from '@mantine/core'
import { IconBrain } from '@tabler/icons-react'
import { getBrainShowUrl } from './brainshow'

export const OpenButton = ({ url }: { url: string }) => (
  <Button
    component="a"
    href={url}
    target="_blank"
    variant="light"
    size="xs"
    leftSection={<IconBrain size={16} />}
  >
    Open in BrainShow
  </Button>
)

export type OpenMapsButtonProps = {
  viewerUrl: string
  datasetId: string
  derivative: string
  /** The ID of one of its results. Default: all of them */
  result?: string
}

/**
 * Opens the maps of an analysis, if there are any. The first one is of a group, if
 * possible, or of a subject: a statistic, if there is one.
 */
export const OpenMapsButton = ({
  viewerUrl,
  datasetId,
  derivative,
  result
}: OpenMapsButtonProps) => {
  const { data } = useRecords(
    'bids/scans',
    {
      datasetId,
      derivative,
      resultId: result,
      layer: 'overlay',
      // Missing subjects come first; "t" is after "effect" and "F"
      $sort: { subject: 1, group: 1, statisticalTest: -1, path: 1 }
    },
    1
  )
  const image = data?.pages[0]?.data[0]?.id
  return (
    image && (
      <OpenButton
        url={getBrainShowUrl(viewerUrl, datasetId, {
          image,
          derivative,
          ...(result && { result })
        })}
      />
    )
  )
}
