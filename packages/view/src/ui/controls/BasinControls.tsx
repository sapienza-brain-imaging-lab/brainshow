import type { BasinFilters } from '@brainshow/data'
import {
  ActionIcon,
  Button,
  NumberInput,
  Popover,
  Stack,
  Text,
  Tooltip
} from '@mantine/core'
import { IconAdjustmentsHorizontal } from '@tabler/icons-react'

const fields: {
  key: keyof BasinFilters
  label: string
  unit?: string
  scale: number
}[] = [
  { key: 'minPeakDistance', label: 'Min peak distance', unit: 'mm', scale: 1 },
  { key: 'minSize', label: 'Min basin size', unit: 'elements', scale: 0 },
  { key: 'minDepth', label: 'Min basin depth', scale: 2 },
  { key: 'minVolume', label: 'Min basin volume', scale: 2 }
]

type BasinControlsProps = {
  filters?: BasinFilters
  onChange: (filters: BasinFilters) => void
  /** Without its name */
  isIcon: boolean
}

/** Which peaks of an overlay have their own basin */
export const BasinControls = ({
  filters = {},
  onChange,
  isIcon
}: BasinControlsProps) => {
  const count = Object.values(filters).filter((value) => value > 0).length
  const label = `Peak filters${count > 0 ? ` (${count})` : ''}`
  return (
    <Popover position="right" shadow="md" withArrow>
      <Popover.Target>
        {isIcon ? (
          <Tooltip label={label}>
            <ActionIcon
              variant={count > 0 ? 'light' : 'subtle'}
              color={count > 0 ? 'blue' : 'gray'}
              aria-label={label}
            >
              <IconAdjustmentsHorizontal size={18} />
            </ActionIcon>
          </Tooltip>
        ) : (
          <Button
            size="compact-xs"
            variant={count > 0 ? 'light' : 'default'}
            leftSection={<IconAdjustmentsHorizontal size={14} />}
            style={{ alignSelf: 'flex-start' }}
          >
            {label}
          </Button>
        )}
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap={8} w={280}>
          <Text size="xs" c="dimmed">
            Peaks that do not pass are joined to the next ones, with their
            basins. Regions that have already been selected do not change
          </Text>
          {fields.map(({ key, label, unit, scale }) => (
            <NumberInput
              key={key}
              size="xs"
              label={label}
              min={0}
              decimalScale={scale}
              value={filters[key] ?? 0}
              onChange={(value) =>
                onChange({ ...filters, [key]: Number(value) || 0 })
              }
              rightSection={
                unit && (
                  <Text size="xs" c="dimmed" pr={8}>
                    {unit}
                  </Text>
                )
              }
              rightSectionWidth={unit ? 70 : undefined}
              styles={{
                root: { display: 'flex', alignItems: 'center', gap: 8 },
                label: { flex: 1, whiteSpace: 'nowrap' },
                wrapper: { width: 130 }
              }}
            />
          ))}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  )
}
