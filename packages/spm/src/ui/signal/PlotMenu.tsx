import { ActionIcon, Menu, Tooltip } from '@mantine/core'
import { IconAdjustments, IconCheck } from '@tabler/icons-react'

type PlotMenuProps = {
  conditions: string[]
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
      key={name}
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
        {conditions.map((condition) =>
          createItem(condition, !hidden.includes(condition), (shown) =>
            onHide(
              shown
                ? hidden.filter((name) => name !== condition)
                : [...hidden, condition]
            )
          )
        )}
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
