import {
  PositionContext,
  SharedProvider,
  useBrainshowClient
} from '@brainshow/data/react'
import { LabelList } from '@brainshow/view/ui'
import { Grid, ScrollArea, Stack, Title } from '@mantine/core'
import { type ReactNode, useMemo } from 'react'
import {
  getBidsEntities,
  getBidsName,
  openScanImage,
  type Scan
} from '../../client'
import { PropertyList } from '../common/PropertyList'
import { RecordDetails } from '../records/RecordDetails'
import { ScanPreview } from './ScanPreview'

export type ScanDetailsProps = {
  scanId: string
  height?: number
  /** E.g. links to other pages, below the name */
  actions?: (scan: Scan) => ReactNode
}

/** Preview of a scan, next to its properties */
export const ScanDetails = ({
  scanId,
  height = 500,
  actions
}: ScanDetailsProps) => (
  <RecordDetails service="bids/scans" id={scanId}>
    {(scan) => (
      // The labels also move the preview
      <SharedProvider
        key={scan.id}
        context={PositionContext}
        initial={undefined}
      >
        <Grid>
          <Grid.Col span={{ base: 12, md: 8 }}>
            <ScanPreview scan={scan} width="100%" height={`${height}px`} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            <ScrollArea h={height}>
              <Stack>
                <Title order={3} size="h6" style={{ overflowWrap: 'anywhere' }}>
                  {getBidsName(scan)}
                </Title>
                {actions && <div>{actions(scan)}</div>}
                {scan.layer === 'atlas' && <ScanLabels scan={scan} />}
                <PropertyList
                  title="BIDS entities"
                  record={getBidsEntities(scan)}
                />
                <PropertyList title="Scan info" record={scan.metadata} />
                <PropertyList title="Scan properties" record={scan.info} />
              </Stack>
            </ScrollArea>
          </Grid.Col>
        </Grid>
      </SharedProvider>
    )}
  </RecordDetails>
)

/** The preview loads the image: here we only read its labels */
const ScanLabels = ({ scan }: { scan: Scan }) => {
  const client = useBrainshowClient()
  const image = useMemo(() => openScanImage(client, scan), [client, scan])
  return <LabelList image={image} />
}
