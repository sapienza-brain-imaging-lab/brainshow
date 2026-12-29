import { type RecordQuery, useRecords } from '@brainshow/bids/client'
import { Button } from '@mantine/core'
import { IconBrain } from '@tabler/icons-react'
import { getBrainShowUrl } from './brainshow'

type OpenButtonProps = { viewerUrl: string; datasetId: string; image: string }

export const OpenButton = ({
  viewerUrl,
  datasetId,
  image
}: OpenButtonProps) => (
  <Button
    component="a"
    href={getBrainShowUrl(viewerUrl, datasetId, image)}
    target="_blank"
    variant="light"
    size="xs"
    leftSection={<IconBrain size={16} />}
  >
    Open in BrainShow
  </Button>
)

type OpenMapButtonProps = {
  viewerUrl: string
  /** Among which maps to choose, e.g. those of a model */
  query: RecordQuery<'bids/scans'> & { datasetId: string }
}

/** Opens a map of a group, if there is one, or of a subject: a statistic, if possible */
export const OpenMapButton = ({ viewerUrl, query }: OpenMapButtonProps) => {
  const { data } = useRecords(
    'bids/scans',
    {
      ...query,
      layer: 'overlay',
      // Missing subjects come first; "t" is after "effect" and "F"
      $sort: { subject: 1, group: 1, statisticalTest: -1, path: 1 }
    },
    1
  )
  const map = data?.pages[0]?.data[0]
  return (
    map && (
      <OpenButton
        viewerUrl={viewerUrl}
        datasetId={query.datasetId}
        image={map.id}
      />
    )
  )
}
