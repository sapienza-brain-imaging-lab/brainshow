import { Box, Table } from '@mantine/core'
import { useState } from 'react'

const rowHeight = 24

type TsvTableProps = {
  /** The first one has the names of the columns */
  rows: string[][]
  /** Those with names, e.g. "001": the others have numbers */
  textColumns?: string[]
  height: number
}

/** Only draws the rows that can be seen, as they can be thousands */
export const TsvTable = ({ rows, textColumns = [], height }: TsvTableProps) => {
  const [top, setTop] = useState(0)
  const [names = [], ...values] = rows
  const isText = names.map((name) => textColumns.includes(name))
  const start = Math.max(0, Math.floor(top / rowHeight) - 5)
  const end = Math.min(
    values.length,
    start + Math.ceil(height / rowHeight) + 10
  )
  const spacer = (count: number) =>
    count > 0 && (
      <tr style={{ height: count * rowHeight }}>
        <td colSpan={names.length + 1} />
      </tr>
    )
  return (
    <Box
      mah={height}
      // It scrolls, rather than making its container wider
      style={{ overflow: 'auto', contain: 'inline-size' }}
      onScroll={(event) => setTop(event.currentTarget.scrollTop)}
    >
      <Table
        stickyHeader
        withRowBorders={false}
        fz="xs"
        verticalSpacing={0}
        w="auto"
        style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
      >
        <Table.Thead>
          <Table.Tr h={rowHeight}>
            <Table.Th />
            {/* biome-ignore-start lint/suspicious/noArrayIndexKey: names can be repeated */}
            {names.map((name, column) => (
              <Table.Th key={column} ta={isText[column] ? 'left' : 'right'}>
                {name}
              </Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {spacer(start)}
          {values.slice(start, end).map((cells, i) => (
            <Table.Tr key={start + i} h={rowHeight}>
              <Table.Td c="dimmed" ta="right">
                {start + i + 1}
              </Table.Td>
              {cells.map((cell, column) => (
                <Table.Td
                  key={column}
                  ta={isText[column] ? 'left' : 'right'}
                  title={cell}
                >
                  {isText[column] ? cell : format(cell)}
                </Table.Td>
              ))}
            </Table.Tr>
          ))}
          {/* biome-ignore-end lint/suspicious/noArrayIndexKey: names can be repeated */}
          {spacer(values.length - end)}
        </Table.Tbody>
      </Table>
    </Box>
  )
}

/** Numbers are saved with all their digits */
const format = (cell: string) => {
  const value = Number(cell)
  return cell === '' || Number.isNaN(value)
    ? cell
    : String(Number(value.toPrecision(4)))
}
