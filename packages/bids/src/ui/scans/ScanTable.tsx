import { Group, Select, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useState } from 'react'
import {
  type BidsEntity,
  bidsEntities,
  getBidsName,
  type Result,
  type Scan,
  useAllRecords,
  useRecord
} from '../../client'
import { getProjectDerivatives, ProjectSelect } from '../datasets/ProjectSelect'
import { type Column, RecordTable } from '../records/RecordTable'
import { ScanDetails, type ScanDetailsProps } from './ScanDetails'

type Filters = {
  /** That has created the derivative */
  project?: string
  /** "raw", or a folder inside "derivatives" */
  derivative?: string
  /** Either of these two */
  subjectId?: string
  group?: string
  sessionId?: string
  type?: Scan['type']
  taskId?: string
  resultId?: string
}

const types = [
  { value: 'anat', label: 'Anatomical images' },
  { value: 'func', label: 'Functional images' },
  { value: 'dwi', label: 'Diffusion images' },
  { value: 'perf', label: 'Perfusion images' },
  { value: 'fmap', label: 'Fieldmaps' }
]

export type ScanTableProps = {
  datasetId: string
  dataType: 'image' | 'surface'
} & Pick<ScanDetailsProps, 'actions'>

/** Images or surfaces of a dataset, with filters and previews */
export const ScanTable = (props: ScanTableProps) => (
  // Filters do not make sense for another dataset
  <FilteredScans key={`${props.datasetId}/${props.dataType}`} {...props} />
)

const FilteredScans = ({ datasetId, dataType, actions }: ScanTableProps) => {
  const [filters, setFilters] = useState<Filters>({})
  const [suffix, setSuffix] = useState('')
  const [debouncedSuffix] = useDebouncedValue(suffix.trim(), 300)
  const { data: dataset } = useRecord('bids/datasets', datasetId)
  const groups = dataset?.groups ?? []
  const { data: subjects = [] } = useAllRecords('bids/subjects', { datasetId })
  const { data: sessions = [] } = useAllRecords('bids/sessions', { datasetId })
  const { data: tasks = [] } = useAllRecords('bids/tasks', { datasetId })

  // Missing values come first: groups are after all the subjects
  const $sort = { group: 1, path: 1 } as const
  const { data: results = [] } = useAllRecords('bids/results', {
    datasetId,
    $sort
  })

  const { project, resultId, ...others } = filters
  const derivatives = project
    ? getProjectDerivatives(dataset, project)
    : ['raw', ...(dataset?.derivatives ?? [])]
  const query = {
    datasetId,
    dataType,
    resultId,
    ...others,
    derivative:
      others.derivative ?? (project ? { $in: derivatives } : undefined),
    suffix: debouncedSuffix || undefined,
    $sort
  }
  const listedResults = results.filter(
    (result) =>
      derivatives.includes(result.derivative) &&
      (Object.keys(others) as (keyof typeof others)[]).every(
        (key) => others[key] === undefined || result[key] === others[key]
      )
  )
  /** The result could be of another subject, for example */
  const change = (changes: Filters) =>
    setFilters({ ...filters, resultId: undefined, ...changes })

  const select = (key: keyof Filters) => ({
    value: filters[key] ?? null,
    onChange: (value: string | null) => change({ [key]: value ?? undefined }),
    clearable: true,
    searchable: true,
    limit: 100
  })

  return (
    <>
      <Group mb="md" align="end">
        <ProjectSelect
          datasetId={datasetId}
          value={project}
          onChange={(project) => change({ project, derivative: undefined })}
        />
        <Select label="Dataset" data={derivatives} {...select('derivative')} />
        <Select
          label="Subject / Group"
          data={[
            ...subjects.map(({ id, name }) => ({
              value: id,
              label: `sub-${name}`
            })),
            ...groups.map((group) => `group-${group}`)
          ]}
          {...select('subjectId')}
          // Groups are at the end: they must not be cut
          limit={undefined}
          value={
            filters.group
              ? `group-${filters.group}`
              : (filters.subjectId ?? null)
          }
          onChange={(value) => {
            const group = groups.find((group) => value === `group-${group}`)
            change({
              group,
              subjectId: group ? undefined : (value ?? undefined),
              sessionId: undefined
            })
          }}
        />
        <Select
          label="Session"
          data={sessions
            .filter(
              ({ subjectId }) =>
                !filters.subjectId || subjectId === filters.subjectId
            )
            .map(({ id, name, subject }) => ({
              value: id,
              label: `sub-${subject}_ses-${name}`
            }))}
          {...select('sessionId')}
          // Those of subjects only
          disabled={!!filters.group}
        />
        <Select label="Type" data={types} {...select('type')} />
        <Select
          label="Task"
          data={tasks.map(({ id, name }) => ({ value: id, label: name }))}
          {...select('taskId')}
        />
        {/* Surfaces do not belong to them */}
        {dataType === 'image' && results.length > 0 && (
          <Select
            label="Results"
            data={getResultOptions(listedResults)}
            {...select('resultId')}
            w={320}
          />
        )}
        <TextInput
          label="Suffix"
          placeholder="e.g. T1w"
          value={suffix}
          onChange={(event) => setSuffix(event.currentTarget.value)}
        />
      </Group>
      <RecordTable
        service="bids/scans"
        query={query}
        columns={(scans) =>
          getColumns(scans, { ...filters, suffix: query.suffix })
        }
        details={({ id }) => <ScanDetails scanId={id} actions={actions} />}
      />
    </>
  )
}

/** By derivative, e.g. "sub-01_task-rest_space-fsLR" */
const getResultOptions = (results: Result[]) =>
  [...Map.groupBy(results, ({ derivative }) => derivative)].map(
    ([group, results]) => ({
      group,
      items: results.map((result) => ({
        value: result.id,
        // Paths do not always have the group. The suffix is that of the main file
        label: getBidsName({ ...result, path: undefined }).replace(
          /_[^_]*$/,
          ''
        )
      }))
    })
  )

type ScanColumn = Column<Scan> & {
  /** Filters that make it useless, as all the values would be the same */
  filters: (keyof Filters | 'suffix')[]
}

const entityColumn = (
  entity: BidsEntity,
  filters: ScanColumn['filters'] = []
): ScanColumn => ({
  // E.g. "Statistical test"
  label: entity
    .replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`)
    .replace(/^./, (letter) => letter.toUpperCase()),
  render: (scan) => scan[entity],
  filters
})

const firstColumns: ScanColumn[] = [
  {
    label: 'Dataset',
    render: ({ derivative }) => derivative,
    filters: ['derivative']
  },
  {
    label: 'Subject / Group',
    render: ({ subject, group }) =>
      subject ? `sub-${subject}` : group && `group-${group}`,
    filters: ['subjectId', 'group']
  },
  {
    label: 'Session',
    render: ({ session }) => session && `ses-${session}`,
    filters: ['sessionId']
  },
  { label: 'Type', render: ({ type }) => type, filters: ['type'] },
  entityColumn('description'),
  { label: 'Suffix', render: ({ suffix }) => suffix, filters: ['suffix'] },
  entityColumn('space')
]
const firstEntities: BidsEntity[] = [
  'subject',
  'group',
  'session',
  'description',
  'space'
]
const allColumns = [
  ...firstColumns,
  ...bidsEntities
    .filter((entity) => !firstEntities.includes(entity))
    .map((entity) => entityColumn(entity, entity === 'task' ? ['taskId'] : []))
]

/** Without those that are empty, or whose value is given by the filters */
const getColumns = (scans: Scan[], query: Filters & { suffix?: string }) =>
  allColumns.filter(
    ({ render, filters }) =>
      filters.every((filter) => query[filter] === undefined) &&
      scans.some((scan) => render(scan) !== undefined)
  )
