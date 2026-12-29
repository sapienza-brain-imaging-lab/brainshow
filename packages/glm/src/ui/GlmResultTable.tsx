import { type Result, useRecord } from '@brainshow/bids/client'
import {
  type Column,
  getProjectDerivatives,
  ProjectSelect,
  RecordTable
} from '@brainshow/bids/ui'
import { Group } from '@mantine/core'
import { useState } from 'react'
import {
  GlmResultDetails,
  type GlmResultDetailsProps
} from './GlmResultDetails'

const columns: Column<Result>[] = [
  { label: 'Dataset', render: ({ derivative }) => derivative },
  {
    label: 'Subject / Group',
    render: ({ subject, group }) =>
      subject ? `sub-${subject}` : `group-${group}`
  },
  { label: 'Session', render: ({ session }) => session && `ses-${session}` },
  { label: 'Task', render: ({ task }) => task },
  { label: 'Space', render: ({ space }) => space },
  { label: 'Data', render: ({ files }) => files.data && 'Yes' }
]

type GlmResultTableProps = { datasetId: string } & Pick<
  GlmResultDetailsProps,
  'actions'
>

/** Statistical models of a dataset, each with its design matrix */
export const GlmResultTable = ({ datasetId, actions }: GlmResultTableProps) => {
  const [project, setProject] = useState<string>()
  const { data: dataset } = useRecord('bids/datasets', datasetId)
  return (
    <>
      <Group mb="md">
        <ProjectSelect
          datasetId={datasetId}
          value={project}
          onChange={setProject}
        />
      </Group>
      <RecordTable
        service="bids/results"
        // Missing values come first: groups are after all the subjects
        query={{
          datasetId,
          resultType: 'glm',
          ...(project && {
            derivative: { $in: getProjectDerivatives(dataset, project) }
          }),
          $sort: { group: 1, path: 1 }
        }}
        columns={columns}
        details={({ id }) => <GlmResultDetails id={id} actions={actions} />}
      />
    </>
  )
}
