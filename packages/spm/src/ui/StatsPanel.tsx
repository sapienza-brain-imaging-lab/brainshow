import type {
  BasinFilters,
  BrainImage,
  BrainMesh,
  BrainPosition
} from '@brainshow/data'
import { useImageData, useImagesData } from '@brainshow/data/react'
import { saveFile, toFileName } from '@brainshow/view/ui'
import {
  ActionIcon,
  Anchor,
  Box,
  Center,
  CloseButton,
  Group,
  SegmentedControl,
  Table,
  Text,
  Tooltip
} from '@mantine/core'
import { useElementSize, useUncontrolled } from '@mantine/hooks'
import { IconDownload } from '@tabler/icons-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { createStatsTable, type StatsTable } from '#/table'
import { isContrast } from '#/types'
import { formatCell, getColumns, type TableName, toTsv } from './columns'

/** What a row is, around its peak */
export type StatsSelection = 'cluster' | 'basin'

export type StatsPanelProps = {
  /** An image with the thresholder of spmHook */
  image: BrainImage
  /** Those of its surfaces, if any */
  meshes?: BrainMesh[]
  /** Also of the downloaded files */
  name?: string
  /** Shown instead of the name */
  title?: ReactNode
  /** Which peaks are listed: the others are joined to them */
  basinFilters?: BasinFilters
  /** Tells the names of the places, if it is where the image is */
  atlas?: BrainImage
  /** Other icons of the header */
  tools?: ReactNode
  /** The clusters or the peaks: if missing, it is only chosen here */
  shown?: TableName
  onShown?: (shown: TableName) => void
  /** The row of what is there is highlighted */
  position?: BrainPosition
  /** Called when a row is clicked, with the position of its peak */
  onSelect?: (
    position: BrainPosition,
    selection: StatsSelection,
    /** With Shift */
    extend: boolean
  ) => void
  onClose?: () => void
}

const kinds: Record<TableName, StatsSelection> = {
  clusters: 'cluster',
  peaks: 'basin'
}

/** Computed again when thresholds, values or filters change, but not colors */
function useStatsTable(
  image: BrainImage,
  meshes?: BrainMesh[],
  filters?: BasinFilters,
  atlas?: BrainImage
) {
  const data = useImageData(image, meshes)
  const atlases = useMemo(() => (atlas ? [atlas] : []), [atlas])
  const [labels] = useImagesData(atlases, meshes)
  const latest = useRef(data)
  latest.current = data
  const maps = data && [data.volume, data.surface.L, data.surface.R]
  // Without a threshold, everything would be a cluster
  const hasThreshold = !!maps?.some((map) => map && map.heightThreshold > -1e9)
  const [volume, left, right] = hasThreshold
    ? maps!.map((map) => map?.clusterization)
    : []
  const [table, setTable] = useState<StatsTable>()
  // biome-ignore lint/correctness/useExhaustiveDependencies: clusters tell when the data have changed
  useEffect(() => {
    if (!latest.current || !hasThreshold) return
    let isCurrent = true
    createStatsTable(latest.current, filters, labels).then((table) => {
      if (isCurrent && table) setTable(table)
    })
    return () => {
      isCurrent = false
    }
  }, [image, volume, left, right, hasThreshold, filters, labels])
  return { data, hasThreshold, table: hasThreshold ? table : undefined }
}

const rowHeight = 25

/**
 * The clusters and the peaks of a statistical map that survive its thresholds, in a table that can be downloaded. It fills its container.
 */
export const StatsPanel = ({
  image,
  meshes,
  name = 'statistics',
  title,
  basinFilters,
  atlas,
  tools,
  shown: requested,
  onShown,
  position,
  onSelect,
  onClose
}: StatsPanelProps) => {
  const [shown, setShown] = useUncontrolled<TableName>({
    value: requested,
    defaultValue: 'clusters',
    onChange: onShown
  })
  const { data, hasThreshold, table } = useStatsTable(
    image,
    meshes,
    basinFilters,
    atlas
  )
  const { metadata } = image.file
  const statistic = isContrast(metadata) ? metadata.Distribution : 'T'
  const current = useMemo(() => {
    const value = position && data?.getValueAt(position)
    return value && table?.find(value)
  }, [data, table, position])

  const save = async () => {
    if (!table) return
    const text = toTsv(table, shown, statistic)
    const type = 'text/tab-separated-values'
    const fileName = `${toFileName(`${name} ${shown}`)}.tsv`
    await saveFile(new Blob([text], { type }), fileName, type)
  }

  return (
    <Box h="100%" display="flex" style={{ flexDirection: 'column' }}>
      <Group justify="space-between" px="sm" py={6} gap="md" wrap="nowrap">
        {title ?? (
          <Text size="sm" fw={500} truncate>
            {name}
          </Text>
        )}
        <Group gap={4} wrap="nowrap" style={{ flex: 'none' }}>
          <SegmentedControl
            size="xs"
            mr={6}
            value={shown}
            onChange={(value) => setShown(value as TableName)}
            data={(['clusters', 'peaks'] as const).map((value) => ({
              value,
              label: `${value.charAt(0).toUpperCase()}${value.slice(1)}${
                table ? ` (${table[value].length})` : ''
              }`
            }))}
          />
          {tools}
          <Tooltip label="Download this table">
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={!table}
              onClick={save}
              aria-label="Download this table"
            >
              <IconDownload size={18} />
            </ActionIcon>
          </Tooltip>
          {onClose && <CloseButton onClick={onClose} aria-label="Close" />}
        </Group>
      </Group>
      {table && table[shown].length > 0 ? (
        <Rows
          key={shown}
          table={table}
          shown={shown}
          statistic={statistic}
          current={current?.[shown === 'clusters' ? 'cluster' : 'peak']}
          onSelect={onSelect}
          onCluster={(number, extend) => {
            setShown('clusters')
            onSelect?.(table.clusters[number - 1]!.position, 'cluster', extend)
          }}
        />
      ) : (
        <Center flex={1}>
          <Text size="sm" c="dimmed">
            {table
              ? 'No cluster survives the thresholds'
              : data && !hasThreshold
                ? 'A height threshold is needed'
                : 'Computing…'}
          </Text>
        </Center>
      )}
    </Box>
  )
}

type RowsProps = Pick<StatsPanelProps, 'onSelect'> & {
  table: StatsTable
  shown: TableName
  statistic: string
  /** The number of the highlighted row */
  current?: number
  /** Called when the number of a cluster is clicked, among the peaks */
  onCluster: (number: number, extend: boolean) => void
}

/** Only draws the rows that can be seen, as peaks can be thousands */
const Rows = ({
  table,
  shown,
  statistic,
  current,
  onSelect,
  onCluster
}: RowsProps) => {
  const columns = getColumns(shown, statistic)
  const rows = table[shown]
  const viewport = useRef<HTMLDivElement>(null)
  const { ref: sizeRef, height } = useElementSize()
  const [top, setTop] = useState(0)
  const start = Math.max(0, Math.floor(top / rowHeight) - 5)
  const end = Math.min(rows.length, start + Math.ceil(height / rowHeight) + 10)

  // Brings the highlighted row into view, below the header
  useEffect(() => {
    const element = viewport.current
    if (!current || !element) return
    const rowTop = (current - 1) * rowHeight
    const visible = element.clientHeight - rowHeight
    if (
      rowTop < element.scrollTop ||
      rowTop + rowHeight > element.scrollTop + visible
    )
      element.scrollTop = rowTop - (visible - rowHeight) / 2
  }, [current])

  const spacer = (count: number) =>
    count > 0 && (
      <tr style={{ height: count * rowHeight }}>
        <td colSpan={columns.length + 1} />
      </tr>
    )
  return (
    <Box ref={sizeRef} flex={1} mih={0}>
      <Box
        ref={viewport}
        h="100%"
        style={{ overflow: 'auto' }}
        onScroll={(event) => setTop(event.currentTarget.scrollTop)}
      >
        <Table
          stickyHeader
          highlightOnHover={!!onSelect}
          withRowBorders={false}
          layout="fixed"
          fz="xs"
          verticalSpacing={0}
          horizontalSpacing={8}
          miw={columns.reduce((sum, { width }) => sum + width, 48)}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          <Table.Thead>
            <Table.Tr h={rowHeight}>
              <Table.Th w={48} />
              {columns.map(({ name, label, hint, width, isText }) => (
                <Table.Th
                  key={name}
                  w={width}
                  ta={isText ? 'left' : 'right'}
                  title={hint}
                >
                  {label}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {spacer(start)}
            {rows.slice(start, end).map((row, i) => {
              const number = start + i + 1
              const isCurrent = number === current
              return (
                <Table.Tr
                  key={number}
                  h={rowHeight}
                  bg={isCurrent ? 'var(--mantine-color-blue-light)' : undefined}
                  aria-current={isCurrent || undefined}
                  style={{
                    cursor: onSelect && 'pointer',
                    userSelect: onSelect && 'none'
                  }}
                  onClick={(event) =>
                    onSelect?.(row.position, kinds[shown], event.shiftKey)
                  }
                >
                  <Table.Td c="dimmed" ta="right">
                    {number}
                  </Table.Td>
                  {columns.map((column) => (
                    <Table.Td
                      key={column.name}
                      ta={column.isText ? 'left' : 'right'}
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={
                        column.isText ? formatCell(column, row) : undefined
                      }
                    >
                      {column.name === 'Cluster' && 'cluster' in row ? (
                        <Anchor
                          component="button"
                          type="button"
                          fz="inherit"
                          aria-label={`Cluster ${row.cluster}`}
                          onClick={(event) => {
                            event.stopPropagation()
                            onCluster(row.cluster, event.shiftKey)
                          }}
                        >
                          {row.cluster}
                        </Anchor>
                      ) : (
                        formatCell(column, row)
                      )}
                    </Table.Td>
                  ))}
                </Table.Tr>
              )
            })}
            {spacer(rows.length - end)}
          </Table.Tbody>
        </Table>
      </Box>
    </Box>
  )
}
