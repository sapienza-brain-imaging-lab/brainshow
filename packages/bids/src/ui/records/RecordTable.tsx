import {
  ActionIcon,
  Box,
  Button,
  Center,
  Loader,
  Table,
  Text
} from '@mantine/core'
import { useIntersection } from '@mantine/hooks'
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react'
import { Fragment, type ReactNode, useEffect, useState } from 'react'
import {
  type BidsService,
  type BidsServices,
  type RecordQuery,
  useRecords
} from '../../client'
import { ErrorMessage } from '../common/ErrorMessage'

export type Column<T> = {
  label: string
  /** Missing values become a dash */
  render: (record: T) => ReactNode
}

export type RecordTableProps<S extends BidsService> = {
  service: S
  query: RecordQuery<S>
  columns:
    | Column<BidsServices[S]>[]
    | ((records: BidsServices[S][]) => Column<BidsServices[S]>[])
  /** Content of the row that is expanded, one at a time */
  details: (record: BidsServices[S]) => ReactNode
}

export const RecordTable = <S extends BidsService>({
  service,
  query,
  columns: getColumns,
  details
}: RecordTableProps<S>) => {
  const [expanded, setExpanded] = useState<string>()
  const {
    data,
    error,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage
  } = useRecords(service, query)

  const { ref, entry } = useIntersection({ rootMargin: '300px' })
  const isEndVisible = entry?.isIntersecting ?? false
  useEffect(() => {
    if (
      isEndVisible &&
      hasNextPage &&
      !isFetchingNextPage &&
      !isFetchNextPageError
    )
      fetchNextPage()
  }, [
    isEndVisible,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage
  ])

  if (!data)
    return error ? (
      <ErrorMessage error={error} />
    ) : (
      <Center p="xl">
        <Loader />
      </Center>
    )

  const records = data.pages.flatMap((page) => page.data)
  const total = data.pages.at(-1)?.total ?? 0
  const columns =
    typeof getColumns === 'function' ? getColumns(records) : getColumns

  return (
    <>
      <Text size="sm" c="dimmed" mb="xs" aria-live="polite">
        {total} {total === 1 ? 'result' : 'results'}
      </Text>
      <Table.ScrollContainer minWidth={300}>
        <Table highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={44} />
              {columns.map(({ label }) => (
                <Table.Th key={label} style={{ whiteSpace: 'nowrap' }}>
                  {label}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {records.map((record) => {
              const isExpanded = expanded === record.id
              return (
                <Fragment key={record.id}>
                  <Table.Tr
                    onClick={() =>
                      setExpanded(isExpanded ? undefined : record.id)
                    }
                    style={{ cursor: 'pointer' }}
                  >
                    <Table.Td>
                      <ActionIcon
                        variant="subtle"
                        size="sm"
                        aria-label="Details"
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? (
                          <IconChevronDown size={16} />
                        ) : (
                          <IconChevronRight size={16} />
                        )}
                      </ActionIcon>
                    </Table.Td>
                    {columns.map(({ label, render }) => (
                      <Table.Td key={label} style={{ whiteSpace: 'nowrap' }}>
                        {render(record) ?? '-'}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                  {isExpanded && (
                    <Table.Tr bg="var(--mantine-color-body)">
                      <Table.Td colSpan={columns.length + 1}>
                        {details(record)}
                      </Table.Td>
                    </Table.Tr>
                  )}
                </Fragment>
              )
            })}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Box ref={ref} ta="center" p="md" mih={1}>
        {isFetchingNextPage && <Loader size="sm" />}
        {isFetchNextPageError && (
          <Button variant="default" onClick={() => fetchNextPage()}>
            Loading failed: try again
          </Button>
        )}
      </Box>
    </>
  )
}
