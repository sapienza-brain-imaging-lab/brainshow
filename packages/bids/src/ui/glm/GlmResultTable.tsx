import type { GlmResult } from '../../client'
import { type Column, RecordTable } from '../records/RecordTable'
import { GlmResultDetails } from './GlmResultDetails'

const columns: Column<GlmResult>[] = [
  { label: 'Dataset', render: ({ derivative }) => derivative },
  {
    label: 'Subject / Group',
    render: ({ subject, group }) =>
      subject ? `sub-${subject}` : `group-${group}`
  },
  { label: 'Session', render: ({ session }) => session && `ses-${session}` },
  { label: 'Task', render: ({ task }) => task },
  { label: 'Space', render: ({ space }) => space },
  { label: 'Data', render: ({ dataId }) => dataId && 'Yes' }
]

/** Statistical models of a dataset, each with its design matrix */
export const GlmResultTable = ({ datasetId }: { datasetId: string }) => (
  <RecordTable
    key={datasetId}
    service="bids/glmresults"
    // Missing values come first: groups are after all the subjects
    query={{ datasetId, $sort: { group: 1, path: 1 } }}
    columns={columns}
    details={({ id }) => <GlmResultDetails id={id} />}
  />
)
