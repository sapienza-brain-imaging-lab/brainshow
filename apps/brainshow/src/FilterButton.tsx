import type { Dataset, Result, Scan } from '@brainshow/bids/client'
import {
  getProjectDerivatives,
  getResultOptions,
  ProjectSelect
} from '@brainshow/bids/ui'
import { ActionIcon, Popover, Select, Stack, Tooltip } from '@mantine/core'
import { IconFilter, IconFilterFilled } from '@tabler/icons-react'
import { type MapFilter, writeFilter } from './address'
import { isFunctionalMap } from './catalog'

type FilterButtonProps = {
  dataset: Dataset
  /** Of whom is shown */
  scans: Scan[]
  results: Result[]
  filter: MapFilter
  onChange: (filter: MapFilter) => void
}

/** Chooses which images are in the menu of the overlays */
export const FilterButton = ({
  dataset,
  scans,
  results,
  filter,
  onChange
}: FilterButtonProps) => {
  const { project, derivative, result } = filter
  const isActive = Object.keys(writeFilter(filter)).length > 0
  const ofProject = project && getProjectDerivatives(dataset, project)
  const maps = scans.filter(
    (scan) =>
      isFunctionalMap(scan) &&
      (!ofProject || ofProject.includes(scan.derivative))
  )
  const derivatives = new Set(maps.map((scan) => scan.derivative))
  // Whom is shown may have none
  if (derivative) derivatives.add(derivative)
  const resultIds = new Set(
    maps
      .filter((scan) => !derivative || scan.derivative === derivative)
      .map((scan) => scan.resultId)
  )
  const common = {
    size: 'xs',
    // A click there must not close the filters
    comboboxProps: { withinPortal: false }
  }
  return (
    <Popover position="bottom-start" shadow="md" width={320}>
      <Popover.Target>
        <Tooltip label="Filter the maps in the menus">
          <ActionIcon
            variant={isActive ? 'light' : 'subtle'}
            color={isActive ? 'blue' : 'gray'}
            aria-label="Filter the maps in the menus"
          >
            {isActive ? (
              <IconFilterFilled size={18} />
            ) : (
              <IconFilter size={18} />
            )}
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <ProjectSelect
            datasetId={dataset.id}
            value={project}
            onChange={(project) => onChange({ project })}
            {...common}
          />
          <Select
            label="Dataset"
            data={[...derivatives].sort()}
            value={derivative ?? null}
            onChange={(name) =>
              onChange({ project, derivative: name ?? undefined })
            }
            clearable
            searchable
            {...common}
          />
          <Select
            label="Results"
            data={getResultOptions(
              results.filter(({ id }) => resultIds.has(id))
            )}
            value={result ?? null}
            onChange={(id) => onChange({ ...filter, result: id ?? undefined })}
            clearable
            searchable
            {...common}
          />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
