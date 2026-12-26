import { type BrainLocation, getPointPosition, locate } from '@brainshow/data'
import { PositionContext, useCatalog, useShared } from '@brainshow/data/react'
import type { WindowLinkKey, WindowLinks } from '@brainshow/view'
import {
  ActionIcon,
  Burger,
  Group,
  Menu,
  NumberInput,
  Text,
  Title,
  Tooltip
} from '@mantine/core'
import {
  IconCheck,
  IconLayoutGrid,
  IconLink,
  IconLinkOff,
  IconPlus,
  IconShare
} from '@tabler/icons-react'
import { type ReactNode, useState } from 'react'
import { Check } from './Check'
import { type LayoutName, layouts } from './layouts'

type HeaderProps = {
  /** The name of the dataset */
  title: string
  /** What is shown: the subject or the group, and its spaces */
  selection: ReactNode
  sidebarOpened: boolean
  onToggleSidebar: () => void
  layout: LayoutName
  onLayout: (layout: LayoutName) => void
  /** Of the coordinates of the crosshair */
  space: string
  windowLinks: WindowLinks
  onWindowLinks: (links: WindowLinks) => void
  /** How many other windows of the app are open */
  peers: number
  /** The address of what the window shows now */
  getLink: () => Promise<string>
}

export const Header = (props: HeaderProps) => (
  <Group h="100%" px="md" justify="space-between" wrap="nowrap">
    <Group wrap="nowrap" gap="sm" miw={0}>
      <Burger
        opened={props.sidebarOpened}
        onClick={props.onToggleSidebar}
        size="sm"
        aria-label="Toggle sidebar"
      />
      <Title order={4} fw={600}>
        BrainShow
      </Title>
      <Tooltip label={props.title} openDelay={500}>
        <Text size="sm" c="dimmed" truncate maw={220} visibleFrom="md">
          {props.title}
        </Text>
      </Tooltip>
      {props.selection}
      <Menu position="bottom-start" shadow="md">
        <Menu.Target>
          <Tooltip label="Layout">
            <ActionIcon variant="subtle" color="gray" aria-label="Layout">
              <IconLayoutGrid size={20} />
            </ActionIcon>
          </Tooltip>
        </Menu.Target>
        <Menu.Dropdown>
          {layouts.map(({ value, label }) => (
            <Menu.Item
              key={value}
              leftSection={<Check checked={value === props.layout} />}
              onClick={() => props.onLayout(value)}
            >
              {label}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Group>
    <Group wrap="nowrap" gap={6} visibleFrom="sm">
      <PointInputs space={props.space} />
      <WindowLinksMenu
        links={props.windowLinks}
        onChange={props.onWindowLinks}
        peers={props.peers}
      />
      <ShareButton getLink={props.getLink} />
    </Group>
  </Group>
)

/** The crosshair, in mm: empty if the coordinates of its vertex are not known */
const PointInputs = ({ space }: Pick<HeaderProps, 'space'>) => {
  const catalog = useCatalog()
  const [position, setPosition] = useShared(PositionContext)
  const point = position?.points[space]
  return (['X', 'Y', 'Z'] as const).map((axis, i) => (
    <NumberInput
      key={axis}
      size="xs"
      w={86}
      leftSection={
        <Text size="xs" c="dimmed" fw={600}>
          {axis}
        </Text>
      }
      decimalScale={1}
      fixedDecimalScale
      step={1}
      hideControls
      value={point?.[i] ?? ''}
      onChange={(value) => {
        if (value === '') return
        const next: BrainLocation = [...(point ?? [0, 0, 0])]
        next[i] = Number(value) || 0
        setPosition(locate(catalog, getPointPosition(space, next)))
      }}
      aria-label={`${axis} coordinate in mm`}
    />
  ))
}

const messages = {
  ready: 'Copy a link to this view',
  copied: 'The link has been copied',
  shown: 'The link is in the address bar'
}

/** Whoever opens the link sees the same, if they can see the dataset */
const ShareButton = ({ getLink }: Pick<HeaderProps, 'getLink'>) => {
  const [state, setState] = useState<keyof typeof messages>('ready')
  const share = async () => {
    const link = getLink()
    try {
      // The browser must be asked at once, during the click
      const text = link.then((link) => new Blob([link], { type: 'text/plain' }))
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/plain': text })
      ])
      setState('copied')
    } catch {
      // Without HTTPS, or a permission, pages cannot copy anything
      window.history.replaceState(window.history.state, '', await link)
      setState('shown')
    }
    setTimeout(() => setState('ready'), 3000)
  }
  return (
    <Tooltip
      label={messages[state]}
      // It must be seen even if the pointer has moved
      opened={state === 'ready' ? undefined : true}
    >
      <ActionIcon
        variant="subtle"
        color={state === 'ready' ? 'gray' : 'blue'}
        onClick={share}
        aria-label={messages.ready}
      >
        {state === 'ready' ? <IconShare size={18} /> : <IconCheck size={18} />}
      </ActionIcon>
    </Tooltip>
  )
}

const windowLinkKeys: { key: WindowLinkKey; label: string }[] = [
  { key: 'location', label: 'Location' },
  { key: 'regions', label: 'Regions' }
]

/** What this window shares with the other windows of the app */
const WindowLinksMenu = ({
  links,
  onChange,
  peers
}: {
  links: WindowLinks
  onChange: (links: WindowLinks) => void
  peers: number
}) => {
  const isLinked = peers > 0 && (links.location || links.regions)
  return (
    <Menu position="bottom-end" shadow="md" width={230}>
      <Menu.Target>
        <Tooltip label="Links with other windows">
          <ActionIcon
            variant={isLinked ? 'light' : 'subtle'}
            color={isLinked ? 'blue' : 'gray'}
            aria-label="Links with other windows"
          >
            {links.location || links.regions ? (
              <IconLink size={18} />
            ) : (
              <IconLinkOff size={18} />
            )}
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          {peers === 0
            ? 'No other windows open'
            : `Shared with ${peers} other window${peers > 1 ? 's' : ''}`}
        </Menu.Label>
        {windowLinkKeys.map(({ key, label }) => (
          <Menu.Item
            key={key}
            leftSection={<Check checked={links[key]} />}
            closeMenuOnClick={false}
            onClick={() => onChange({ ...links, [key]: !links[key] })}
          >
            {label}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item
          leftSection={<IconPlus size={14} />}
          onClick={() => window.open(window.location.href, '_blank')}
        >
          Open another window
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  )
}
