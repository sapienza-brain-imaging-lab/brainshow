import type { ShownImage } from '@brainshow/data'
import { Button, Menu, Text, Tooltip } from '@mantine/core'
import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import type { SummaryMethod } from '#/summary'

type PlaceMenuProps = {
  /** Of the region that is selected */
  name?: string
  regions: ShownImage[]
  /** The ID of a region: without it, the crosshair */
  selected?: string
  onSelect: (id?: string) => void
  method: SummaryMethod
  onMethod: (method: SummaryMethod) => void
}

const crosshair = 'Crosshair'

const methods: Record<SummaryMethod, string> = {
  eigenvariate: 'First eigenvariate',
  mean: 'Mean'
}

/** Where the signal is, and how that of a region is summarized */
export const PlaceMenu = ({
  name = crosshair,
  regions,
  selected,
  onSelect,
  method,
  onMethod
}: PlaceMenuProps) => {
  const createItem = (
    key: string,
    name: string,
    checked: boolean,
    onClick: () => void
  ) => (
    <Menu.Item
      key={key}
      role="menuitemradio"
      aria-checked={checked}
      leftSection={
        <IconCheck size={14} visibility={checked ? 'visible' : 'hidden'} />
      }
      onClick={onClick}
    >
      {name}
    </Menu.Item>
  )
  return (
    <Menu position="top-end" shadow="md" withinPortal>
      <Menu.Target>
        <Tooltip label={`Signal at: ${name}`}>
          <Button
            variant="default"
            size="xs"
            mr={6}
            maw={130}
            rightSection={<IconChevronDown size={14} />}
            aria-label={`Signal at: ${name}`}
          >
            <Text size="xs" truncate>
              {name}
            </Text>
          </Button>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown mah="60vh" style={{ overflowY: 'auto' }}>
        <Menu.Label>Signal at</Menu.Label>
        {createItem('crosshair', crosshair, !selected, () => onSelect())}
        {regions.map(({ id, name }) =>
          createItem(`region ${id}`, name, id === selected, () => onSelect(id))
        )}
        <Menu.Divider />
        <Menu.Label>Summary of regions</Menu.Label>
        {(Object.keys(methods) as SummaryMethod[]).map((key) =>
          createItem(key, methods[key], key === method, () => onMethod(key))
        )}
      </Menu.Dropdown>
    </Menu>
  )
}
