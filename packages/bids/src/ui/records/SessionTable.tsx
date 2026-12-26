import { SimpleGrid } from '@mantine/core'
import type { Session } from '../../client'
import { PropertyList } from '../common/PropertyList'
import { RecordDetails } from './RecordDetails'
import { type Column, RecordTable } from './RecordTable'

const columns: Column<Session>[] = [
  { label: 'Subject', render: ({ subject }) => subject },
  { label: 'Session', render: ({ name }) => name }
]

/** Sessions of a dataset, with their properties and those of the subject */
export const SessionTable = ({ datasetId }: { datasetId: string }) => (
  <RecordTable
    key={datasetId}
    service="bids/sessions"
    query={{ datasetId }}
    columns={columns}
    details={({ id, subjectId }) => (
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <RecordDetails service="bids/subjects" id={subjectId}>
          {({ metadata }) => <PropertyList title="Subject" record={metadata} />}
        </RecordDetails>
        <RecordDetails service="bids/sessions" id={id}>
          {({ metadata }) => <PropertyList title="Session" record={metadata} />}
        </RecordDetails>
      </SimpleGrid>
    )}
  />
)
