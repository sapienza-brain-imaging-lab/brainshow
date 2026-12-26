import { Table, Text, Title } from '@mantine/core'

export type PropertyListProps = {
  title?: string
  record?: Record<string, unknown>
}

export const PropertyList = ({ title, record = {} }: PropertyListProps) => {
  const entries = Object.entries(record).filter(
    ([, value]) => value !== undefined
  )
  return (
    <section>
      {title && (
        <Title order={3} size="h6" mb={4}>
          {title}
        </Title>
      )}
      {entries.length === 0 ? (
        <Text size="sm" c="dimmed">
          None
        </Text>
      ) : (
        <Table withRowBorders={false} verticalSpacing={2} fz="sm">
          <Table.Tbody>
            {entries.map(([key, value]) => (
              <Table.Tr key={key}>
                <Table.Th
                  w="40%"
                  c="dimmed"
                  fw={400}
                  style={{ verticalAlign: 'top' }}
                >
                  {key}
                </Table.Th>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>
                  {format(value)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </section>
  )
}

const format = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item !== 'object')
    ? value.join(', ')
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
