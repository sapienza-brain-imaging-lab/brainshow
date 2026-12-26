import { Group, Select, TextInput } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { useMemo, useState } from 'react'
import {
  type BidsEntity,
  bidsEntities,
  type Scan,
  useAllRecords,
  useRecord
} from '../../client'
import { type Column, RecordTable } from '../records/RecordTable'
import { ScanDetails, type ScanDetailsProps } from './ScanDetails'

type Filters = {
  /** "raw", or a folder inside "derivatives" */
  derivative?: string
  /** Either of these two */
  subjectId?: string
  group?: string
  sessionId?: string
  type?: Scan['type']
  taskId?: string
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

  const query = useMemo(
    () => ({
      datasetId,
      dataType,
      ...filters,
      suffix: debouncedSuffix || undefined,
      // Missing values come first: groups are after all the subjects
      $sort: { group: 1, path: 1 } as const
    }),
    [datasetId, dataType, filters, debouncedSuffix]
  )

  const select = (key: keyof Filters) => ({
    value: filters[key] ?? null,
    onChange: (value: string | null) =>
      setFilters({ ...filters, [key]: value ?? undefined }),
    clearable: true,
    searchable: true,
    limit: 100
  })

  return (
    <>
      <Group mb="md" align="end">
        <Select
          label="Dataset"
          data={['raw', ...(dataset?.derivatives ?? [])]}
          {...select('derivative')}
        />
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
            setFilters({
              ...filters,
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
        columns={(scans) => getColumns(scans, query)}
        details={({ id }) => <ScanDetails scanId={id} actions={actions} />}
      />
    </>
  )
}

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
