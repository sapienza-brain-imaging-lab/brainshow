import {
  type Dataset,
  everybody,
  openScanImage,
  useAllRecords,
  useRecord
} from '@brainshow/bids/client'
import { ErrorMessage } from '@brainshow/bids/ui'
import { areLinked, getImageId } from '@brainshow/data'
import { useBrainshowClient } from '@brainshow/data/react'
import { Center, Group, Loader, Select, Text, Tooltip } from '@mantine/core'
import { IconAlertTriangle } from '@tabler/icons-react'
import { type ReactNode, useMemo } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { findName, getLabels, getLocalName } from './address'
import { createCatalog, getFirstBackgrounds, getSpaceOptions } from './catalog'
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
  const saved = useSavedWindow(useLocation().hash.slice(1))
  if (error || datasetError)
    return <ErrorMessage error={error ?? datasetError!} />
  if (!dataset || !subjects || !saved) return <Loading />

  const owners = [
    ...subjects.map(({ name }) => `sub-${name}`),
    ...(dataset.groups ?? []).map((group) => `group-${group}`)
  ]
  const requested = params.get('of')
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
      owner={owner}
      space={params.get('space')}
      topology={params.get('topology')}
      image={params.get('image')}
      onSelect={(selection) =>
        setParams(
          { dataset: datasetId, of: owner, ...selection },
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
            // The same spaces, if they exist
            const others = [...params].filter(
              ([key]) => key === 'space' || key === 'topology'
            )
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

const Loading = () => (
  <Center h="100vh">
    <Loader />
  </Center>
)

type OwnerImagesProps = {
  dataset: Dataset
  /** What the address says about the window */
  saved: RequestedWindow
  /** E.g. "sub-01" or "group-all" */
  owner: string
  /** The requested ones: if they do not exist, others are shown */
  space: string | null
  topology: string | null
  /** ID of the scan to be shown at first */
  image: string | null
  onSelect: (selection: Record<string, string>) => void
  ownerSelect: ReactNode
}

const OwnerImages = ({
  dataset,
  saved,
  owner,
  space: requestedSpace,
  topology: requestedTopology,
  image,
  onSelect,
  ownerSelect
}: OwnerImagesProps) => {
  const client = useBrainshowClient()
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
  const error = ownError ?? commonError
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
  const catalog = useMemo(
    () =>
      scans && (space || topology)
        ? createCatalog(client, scans, owner, { space, topology })
        : undefined,
    [client, scans, owner, space, topology]
  )
  if (error) return <ErrorMessage error={error} />
  if (!scans) return <Loading />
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
  const getAddress = (text: string) => {
    const url = new URL(window.location.href)
    url.search = new URLSearchParams({
      dataset: datasetId,
      of: owner,
      ...selected
    }).toString()
    url.hash = text
    return url.href
  }
  if (!catalog) return <Center h="100vh">{selection}</Center>
  return (
    <Page
      key={`${space} ${topology} ${saved.text}`}
      title={dataset.name}
      getAddress={getAddress}
      saved={saved}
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
