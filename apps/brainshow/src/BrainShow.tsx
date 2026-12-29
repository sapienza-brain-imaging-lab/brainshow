import {
  type Dataset,
  everybody,
  openScanImage,
  useAllRecords,
  useRecord
} from '@brainshow/bids/client'
import { ErrorMessage, getProjectDerivatives } from '@brainshow/bids/ui'
import { areLinked, getImageId } from '@brainshow/data'
import { useBrainshowClient } from '@brainshow/data/react'
import { Center, Group, Loader, Select, Text, Tooltip } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { type ReactNode, useMemo, useRef, useState } from 'react'
import {
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams
} from 'react-router'
import {
  findName,
  getLabels,
  getLocalName,
  type MapFilter,
  readFilter,
  writeFilter
} from './address'
import {
  createCatalog,
  filterMaps,
  getFirstBackgrounds,
  getSpaceOptions
} from './catalog'
import { FilterButton } from './FilterButton'
import type { LeftWindow } from './page/moved'
import { Page } from './page/Page'
import { type RequestedWindow, useSavedWindow } from './page/useSavedWindow'

/**
 * Maps and atlases on the surfaces and in the slices of a brain: those of a
 * subject, or of a group, that are in the same space or have the same topology,
 * together with those of "group-all".
 * The address of the page tells which ones.
 */
export const BrainShow = ({ datasetId }: { datasetId: string }) => {
  // Unlike those in lists, it has the groups
  const { data: dataset, error: datasetError } = useRecord(
    'bids/datasets',
    datasetId
  )
  const { data: subjects, error } = useAllRecords('bids/subjects', {
    datasetId
  })
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const opened = useOpenedLocation()
  const saved = useSavedWindow(opened.hash.slice(1))
  const current = useRef<LeftWindow>(undefined)
  // Not if the user goes back: that was another window
  const isMoved = useNavigationType() === 'REPLACE'
  if (error || datasetError)
    return <ErrorMessage error={error ?? datasetError!} />
  if (!dataset || !subjects || !saved) return <Loading />

  const owners = [
    ...subjects.map(({ name }) => `sub-${name}`),
    ...(dataset.groups ?? []).map((group) => `group-${group}`)
  ]
  const requested = params.get('of')
  const filter = readFilter(params)
  const groups = owners.filter((owner) => owner.startsWith('group-'))
  const all = `group-${everybody}`
  const owner =
    requested ?? (groups.includes(all) ? all : (groups[0] ?? owners[0]))
  if (!owner || !owners.includes(owner))
    return (
      <Center h="100vh">
        <Text>
          {owner ? `${owner} not found` : 'This dataset has no images.'}
        </Text>
      </Center>
    )
  return (
    <OwnerImages
      key={owner}
      dataset={dataset}
      saved={saved}
      windowId={opened.key}
      left={isMoved ? current.current : undefined}
      onChange={(window) => {
        current.current = window
      }}
      owner={owner}
      space={params.get('space')}
      topology={params.get('topology')}
      image={params.get('image')}
      filter={filter}
      onFilter={(filter) => {
        const others = [...params].filter(([key]) => !filterKeys.includes(key))
        const search = new URLSearchParams([
          ...others,
          ...Object.entries(writeFilter(filter))
        ])
        // The window remains as it is: only its menus change
        navigate(
          { search: `${search}`, hash },
          { replace: true, state: shared }
        )
      }}
      onSelect={(selection) =>
        setParams(
          {
            dataset: datasetId,
            of: owner,
            ...selection,
            ...writeFilter(filter)
          },
          { replace: true }
        )
      }
      ownerSelect={
        <Select
          aria-label="Subject / Group"
          size="xs"
          w={150}
          data={owners}
          value={owner}
          onChange={(of) => {
            if (!of) return
            // The same spaces, if they exist. Results are not of others
            const kept = ['space', 'topology', 'project', 'derivative']
            const others = [...params].filter(([key]) => kept.includes(key))
            setParams([['dataset', datasetId], ['of', of], ...others], {
              replace: true
            })
          }}
          allowDeselect={false}
          searchable
        />
      }
    />
  )
}

const filterKeys = ['project', 'derivative', 'result']

/** That of a window that is shared, or filtered, and then of what is shown after it */
const shared = { isShared: true }

/**
 * The address from which the window must be created: that of a link made here is
 * already shown, unless the user goes back to it
 */
function useOpenedLocation() {
  const location = useLocation()
  const isOwn = useNavigationType() !== 'POP' && location.state?.isShared
  const [opened, setOpened] = useState(location)
  if (!isOwn && opened !== location) setOpened(location)
  return opened
}

const Loading = () => (
  <Center h="100vh">
    <Loader />
  </Center>
)

type OwnerImagesProps = {
  dataset: Dataset
  /** What the address says about the window */
  saved: RequestedWindow
  /** Another one for each address that is opened */
  windowId: string
  /** The window before this one, if only what is shown has changed */
  left?: LeftWindow
  onChange: (window: LeftWindow) => void
  /** E.g. "sub-01" or "group-all" */
  owner: string
  /** The requested ones: if they do not exist, others are shown */
  space: string | null
  topology: string | null
  /** ID of the scan to be shown at first */
  image: string | null
  filter: MapFilter
  onFilter: (filter: MapFilter) => void
  onSelect: (selection: Record<string, string>) => void
  ownerSelect: ReactNode
}

const OwnerImages = ({
  dataset,
  saved,
  windowId,
  left,
  onChange,
  owner,
  space: requestedSpace,
  topology: requestedTopology,
  image,
  filter,
  onFilter,
  onSelect,
  ownerSelect
}: OwnerImagesProps) => {
  const client = useBrainshowClient()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const name = owner.slice(owner.indexOf('-') + 1)
  const datasetId = dataset.id
  const { data: own, error: ownError } = useAllRecords('bids/scans', {
    datasetId,
    ...(owner.startsWith('group-') ? { group: name } : { subject: name })
  })
  const { data: common, error: commonError } = useAllRecords('bids/scans', {
    datasetId,
    group: everybody
  })
  const { data: results, error: resultError } = useAllRecords('bids/results', {
    datasetId
  })
  const error = ownError ?? commonError ?? resultError
  const scans = useMemo(
    () =>
      own &&
      common &&
      (owner === `group-${everybody}` ? own : [...own, ...common]),
    [own, common, owner]
  )
  const options = useMemo(
    () => getSpaceOptions(scans ?? [], owner),
    [scans, owner]
  )
  const choose = (names: string[], requested: string | null) => {
    const local = names.map((name) => getLocalName(name, datasetId, owner))
    const selected = findName(local, requested) ?? local[0]
    const labels = getLabels(local)
    return {
      name: names[local.indexOf(selected!)],
      selected,
      data: local.map((value, i) => ({ value, label: labels[i]! }))
    }
  }
  const spaces = choose(options.spaces, requestedSpace)
  const topologies = choose(options.topologies, requestedTopology)
  const { name: space } = spaces
  const { name: topology } = topologies
  const allMaps = useMemo(
    () =>
      scans && results && (space || topology)
        ? createCatalog(client, scans, owner, { space, topology }, results)
        : undefined,
    [client, scans, results, owner, space, topology]
  )
  const { project, derivative, result } = filter
  const catalog = useMemo(() => {
    if (!allMaps || !scans || !(project || derivative || result)) return allMaps
    const ofProject = project && getProjectDerivatives(dataset, project)
    return filterMaps(
      client,
      allMaps,
      scans,
      (scan) =>
        (!ofProject || ofProject.includes(scan.derivative)) &&
        (!derivative || scan.derivative === derivative) &&
        (!result || scan.resultId === result)
    )
  }, [client, allMaps, scans, dataset, project, derivative, result])
  if (error) return <ErrorMessage error={error} />
  if (!own || !scans || !results) return <Loading />
  const requested = scans.find(({ id }) => id === image)
  const selected = {
    ...(spaces.selected && { space: spaces.selected }),
    ...(topologies.selected && { topology: topologies.selected })
  }
  const select = (changes: Record<string, string>) =>
    onSelect({ ...selected, ...changes })
  const isUnlinked =
    catalog &&
    space &&
    topology &&
    !areLinked(
      catalog,
      catalog.fiducials.map(({ file }) => file)
    )
  const selection = (
    <Group gap="xs" wrap="nowrap">
      {ownerSelect}
      <SpaceSelect
        label="Space of the volumes"
        {...spaces}
        onChange={(space) => select({ space })}
      />
      <SpaceSelect
        label="Topology of the surfaces"
        {...topologies}
        onChange={(topology) => select({ topology })}
      />
      <FilterButton
        dataset={dataset}
        scans={own}
        results={results}
        filter={filter}
        onChange={onFilter}
      />
      {isUnlinked && (
        <Tooltip
          label={`No surface has coordinates in ${spaces.selected}: slices and surfaces cannot show the same point`}
          multiline
          w={260}
        >
          <IconAlertTriangle
            size={18}
            color="var(--mantine-color-yellow-5)"
            role="img"
            aria-label="Slices and surfaces are not linked"
          />
        </Tooltip>
      )}
    </Group>
  )
  /** Without what was only requested at first */
  const share = (text: string) => {
    const url = new URL(window.location.href)
    const isUnchanged = navigationType === 'PUSH' && url.hash === `#${text}`
    url.search = new URLSearchParams({
      dataset: datasetId,
      of: owner,
      ...selected,
      ...writeFilter(filter)
    }).toString()
    url.hash = text
    if (!isUnchanged) {
      // This becomes the previous page, so that "back" returns to it
      const { search, hash } = url
      navigate({ search, hash }, { replace: true, state: shared })
      navigate({ search, hash }, { state: shared })
    }
    return url.href
  }
  if (!catalog) return <Center h="100vh">{selection}</Center>
  return (
    <Page
      key={`${space} ${topology} ${windowId}`}
      title={dataset.name}
      onShare={share}
      saved={saved}
      left={left}
      onChange={onChange}
      catalog={catalog}
      request={{
        images: [
          ...(requested?.dataType === 'image'
            ? [getImageId(openScanImage(client, requested))]
            : []),
          ...getFirstBackgrounds(client, scans, owner, { space, topology })
        ],
        surfaceType:
          requested?.dataType === 'surface' ? requested.suffix : undefined
      }}
      selection={selection}
    />
  )
}

type SpaceSelectProps = {
  label: string
  data: { value: string; label: string }[]
  selected?: string
  onChange: (value: string) => void
}

const SpaceSelect = ({ label, data, selected, onChange }: SpaceSelectProps) =>
  data.length > 0 && (
    <Tooltip label={label} openDelay={500}>
      <Select
        aria-label={label}
        size="xs"
        w={140}
        data={data}
        value={selected ?? null}
        onChange={(value) => value && onChange(value)}
        allowDeselect={false}
      />
    </Tooltip>
  )
