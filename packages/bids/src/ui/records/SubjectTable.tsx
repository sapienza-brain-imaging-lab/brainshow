import type { Subject } from '../../client'
import { PropertyList } from '../common/PropertyList'
import { RecordDetails } from './RecordDetails'
import { type Column, RecordTable } from './RecordTable'

const columns: Column<Subject>[] = [
  { label: 'Name', render: ({ name }) => name }
]

/** Subjects of a dataset, with their properties */
export const SubjectTable = ({ datasetId }: { datasetId: string }) => (
  <RecordTable
    key={datasetId}
    service="bids/subjects"
    query={{ datasetId }}
    columns={columns}
    details={({ id }) => (
      <RecordDetails service="bids/subjects" id={id}>
        {({ metadata }) => <PropertyList record={metadata} />}
      </RecordDetails>
    )}
  />
)
