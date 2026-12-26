import { useShared } from '@brainshow/data/react'
import {
  ActionIcon,
  Box,
  Collapse,
  Group,
  Menu,
  Stack,
  Text,
  Tooltip
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconChevronDown,
  IconEye,
  IconEyeOff,
  IconStack2
} from '@tabler/icons-react'
import {
  backgroundContexts,
  ImageMenuItems,
  useImageMenu
} from '../ImageMenuItems'
import { ImageSettings } from './ImageSettings'
import { classes, Styles } from './styles'

export type LayerSectionProps = {
  title: string
  kind: 'volume' | 'surface'
}

/**
 * The volume behind the slices, or the data shown on the surfaces. Collapsed,
 * only its name and the main commands are shown.
 */
export const LayerSection = ({ title, kind }: LayerSectionProps) => {
  const [layer, onChange] = useShared(backgroundContexts[kind])
  const isEmpty = useImageMenu(kind).length === 0
  const [opened, { toggle }] = useDisclosure(false)
  return (
    <Stack gap={4}>
      <Styles />
      <Text className={classes.section}>{title}</Text>
      <Group gap={2} wrap="nowrap">
        {layer ? (
          <Tooltip label={layer.collection} openDelay={500}>
            <Text size="sm" fw={500} flex={1} truncate>
              {layer.name}
            </Text>
          </Tooltip>
        ) : (
          <Text size="xs" c="dimmed" flex={1}>
            {isEmpty ? 'Not available' : 'None'}
          </Text>
        )}
        <Menu position="bottom-end" shadow="md" withinPortal>
          <Menu.Target>
            <Tooltip label={`Choose the ${title.toLowerCase()}`}>
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={isEmpty}
                aria-label={`Choose the ${title.toLowerCase()}`}
              >
                <IconStack2 size={18} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown className={classes.menu}>
            <ImageMenuItems list={kind} />
          </Menu.Dropdown>
        </Menu>
        {layer && (
          <>
            <VisibilityButton
              visible={layer.visible}
              onChange={(visible) => onChange({ ...layer, visible })}
            />
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={toggle}
              aria-label={opened ? 'Fewer options' : 'More options'}
              aria-expanded={opened}
            >
              <IconChevronDown
                size={16}
                style={{ transform: opened ? 'rotate(180deg)' : undefined }}
              />
            </ActionIcon>
          </>
        )}
      </Group>
      {layer && (
        <Collapse expanded={opened}>
          <Box className={classes.panel}>
            <ImageSettings key={layer.id} item={layer} onChange={onChange} />
          </Box>
        </Collapse>
      )}
    </Stack>
  )
}

export const VisibilityButton = ({
  visible,
  onChange
}: {
  visible: boolean
  onChange: (visible: boolean) => void
}) => (
  <ActionIcon
    variant="subtle"
    color="gray"
    onClick={() => onChange(!visible)}
    aria-label={visible ? 'Hide' : 'Show'}
  >
    {visible ? <IconEye size={18} /> : <IconEyeOff size={18} />}
  </ActionIcon>
)
