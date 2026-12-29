import { SortableItem, SortableList } from '@brainshow/view/ui'
import { ActionIcon, Group, Menu, Tooltip } from '@mantine/core'
import { IconAdjustments, IconCheck } from '@tabler/icons-react'

type PlotMenuProps = {
  /** Also the hidden ones, in order */
  conditions: string[]
  onMove: (from: number, to: number) => void
  hidden: string[]
  onHide: (conditions: string[]) => void
  showLegend: boolean
  onLegend: (shown: boolean) => void
  /** There is nothing to copy */
  isEmpty: boolean
  onCopyPlot: () => void
  onCopyLegend: () => void
}

/** What a plot shows, and how to use it elsewhere */
export const PlotMenu = ({
  conditions,
  onMove,
  hidden,
  onHide,
  showLegend,
  onLegend,
  isEmpty,
  onCopyPlot,
  onCopyLegend
}: PlotMenuProps) => {
  const createItem = (
    name: string,
    checked: boolean,
    onChange: (checked: boolean) => void
  ) => (
    <Menu.Item
      flex={1}
      role="menuitemcheckbox"
      aria-checked={checked}
      leftSection={
        <IconCheck size={14} visibility={checked ? 'visible' : 'hidden'} />
      }
      closeMenuOnClick={false}
      onClick={() => onChange(!checked)}
    >
      {name}
    </Menu.Item>
  )
  return (
    <Menu position="top-end" shadow="md" withinPortal>
      <Menu.Target>
        <Tooltip label="Plot options">
          <ActionIcon variant="subtle" color="gray" aria-label="Plot options">
            <IconAdjustments size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown mah="60vh" style={{ overflowY: 'auto' }}>
        <Menu.Label>Conditions</Menu.Label>
        <SortableList ids={conditions} onMove={onMove}>
          {conditions.map((condition) => (
            <SortableItem key={condition} id={condition} name={condition}>
              {(handle) => (
                <Group gap={0} wrap="nowrap">
                  {handle}
                  {createItem(condition, !hidden.includes(condition), (shown) =>
                    onHide(
                      shown
                        ? hidden.filter((name) => name !== condition)
                        : [...hidden, condition]
                    )
                  )}
                </Group>
              )}
            </SortableItem>
          ))}
        </SortableList>
        <Menu.Divider />
        {createItem('Legend', showLegend, onLegend)}
        <Menu.Divider />
        <Menu.Item onClick={onCopyPlot} disabled={isEmpty}>
          Copy plot
        </Menu.Item>
        <Menu.Item onClick={onCopyLegend} disabled={isEmpty || !showLegend}>
          Copy legend
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}
