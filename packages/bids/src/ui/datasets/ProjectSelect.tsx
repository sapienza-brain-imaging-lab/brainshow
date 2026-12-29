import { Select, type SelectProps } from '@mantine/core'
import { type Dataset, useRecord } from '../../client'

export type ProjectSelectProps = {
  datasetId: string
  value?: string
  onChange: (project?: string) => void
} & Pick<SelectProps, 'size' | 'comboboxProps'>

/** The projects that have created derivatives of a dataset: hidden, if there are none */
export const ProjectSelect = ({
  datasetId,
  value,
  onChange,
  ...props
}: ProjectSelectProps) => {
  const { data: dataset } = useRecord('bids/datasets', datasetId)
  const projects = Object.values(dataset?.derivative ?? {}).flatMap(
    ({ project }) => project ?? []
  )
  return (
    (projects.length > 0 || value) && (
      <Select
        label="Project"
        data={[...new Set(projects)].sort()}
        value={value ?? null}
        onChange={(project) => onChange(project ?? undefined)}
        clearable
        searchable
        {...props}
      />
    )
  )
}

/** The folders of the derivatives that a project has created */
export const getProjectDerivatives = (
  dataset: Dataset | undefined,
  project: string
) =>
  Object.entries(dataset?.derivative ?? {})
    .filter(([, derivative]) => derivative.project === project)
    .map(([folder]) => folder)
