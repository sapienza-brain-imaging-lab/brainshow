import {
  Box,
  Group,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
  UnstyledButton
} from '@mantine/core'
import { IconCheck } from '@tabler/icons-react'
import { getSolidColormap } from '../index'
import {
  colormapGroups,
  getColormapLabel,
  getGradient,
  solidColors
} from './colormaps'
import { classes, Styles } from './styles'

export type ColormapPickerProps = {
  value: string
  /** Called once, when a color map is chosen */
  onSelect: (name: string) => void
}

/** Color maps by purpose, each one previewed; solid colors come first */
export const ColormapPicker = ({ value, onSelect }: ColormapPickerProps) => {
  return (
    <ScrollArea.Autosize mah={420} type="auto" offsetScrollbars>
      <Styles />
      <Stack gap="sm" w={250}>
        <div>
          <Text className={classes.pickerGroup}>Solid colors</Text>
          <Group gap={6}>
            {solidColors.map((color) => {
              const name = getSolidColormap(color)
              return (
                <Tooltip key={color} label={color} openDelay={400}>
                  <UnstyledButton
                    className={classes.solid}
                    data-selected={value === name || undefined}
                    style={{ background: color }}
                    onClick={() => onSelect(name)}
                    aria-label={`Solid ${color}`}
                  />
                </Tooltip>
              )
            })}
          </Group>
        </div>
        {colormapGroups.map(({ label, names }) => (
          <div key={label}>
            <Text className={classes.pickerGroup}>{label}</Text>
            <Stack gap={1}>
              {names.map((name) => (
                <UnstyledButton
                  key={name}
                  className={classes.pickerRow}
                  data-selected={value === name || undefined}
                  onClick={() => onSelect(name)}
                >
                  <Box
                    className={classes.pickerPreview}
                    style={{ background: getGradient(name) }}
                  />
                  <Text size="xs" flex={1} truncate>
                    {getColormapLabel(name)}
                  </Text>
                  {value === name && <IconCheck size={14} />}
                </UnstyledButton>
              ))}
            </Stack>
          </div>
        ))}
      </Stack>
    </ScrollArea.Autosize>
  )
}
