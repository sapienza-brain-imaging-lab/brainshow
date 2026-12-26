import { useShared } from '@brainshow/data/react'
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from '@dnd-kit/modifiers'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ActionIcon,
  Box,
  Collapse,
  Group,
  Menu,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import {
  IconChevronDown,
  IconGripVertical,
  IconPlus,
  IconTrash,
  IconWand
} from '@tabler/icons-react'
import { useState } from 'react'
import { ActiveRegionContext } from '#/react'
import { ImageMenuItems, mapContexts, useImageMenu } from '../ImageMenuItems'
import {
  ImageSettings,
  type ImageSettingsOptions,
  type ImageSettingsProps
} from './ImageSettings'
import { VisibilityButton } from './LayerSection'
import { classes, Styles } from './styles'

export type ImageListProps = ImageSettingsOptions & {
  title: string
  list: 'overlays' | 'regions'
}

/** The first image is drawn on top of the others */
export const ImageList = ({ title, list, ...options }: ImageListProps) => {
  const [items, onChange] = useShared(mapContexts[list])
  const isEmpty = useImageMenu(list).length === 0
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const from = items.findIndex(({ id }) => id === active.id)
    const to = items.findIndex(({ id }) => id === over.id)
    onChange(arrayMove(items, from, to))
  }
  const singular = title.toLowerCase().replace(/s$/, '')

  return (
    <Stack gap={6}>
      <Styles />
      <Group justify="space-between">
        <Text className={classes.section}>{title}</Text>
        <Menu position="bottom-end" shadow="md" withinPortal>
          <Menu.Target>
            <Tooltip label={`Add ${singular}`}>
              <ActionIcon
                variant="subtle"
                color="gray"
                disabled={isEmpty}
                aria-label={`Add ${singular}`}
              >
                <IconPlus size={18} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown className={classes.menu}>
            <ImageMenuItems list={list} />
          </Menu.Dropdown>
        </Menu>
      </Group>
      {items.length === 0 && (
        <Text size="xs" c="dimmed">
          No {title.toLowerCase()}
        </Text>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={onDragEnd}
      >
        <SortableContext
          items={items.map(({ id }) => id)}
          strategy={verticalListSortingStrategy}
        >
          {items.map((item) => (
            <ImageCard
              key={item.id}
              item={item}
              {...options}
              onChange={(changed) =>
                onChange(items.map((i) => (i.id === changed.id ? changed : i)))
              }
              onRemove={() =>
                onChange(items.filter(({ id }) => id !== item.id))
              }
            />
          ))}
        </SortableContext>
      </DndContext>
    </Stack>
  )
}

/** Whether the next selections change a region, or start another one */
const SelectionButton = ({ id }: { id: string }) => {
  const [activeRegion, setActiveRegion] = useShared(ActiveRegionContext)
  const isActive = id === activeRegion
  return (
    <Tooltip
      label={isActive ? 'Changed by the selection' : 'Change it by selecting'}
    >
      <ActionIcon
        variant={isActive ? 'light' : 'subtle'}
        color={isActive ? 'blue' : 'gray'}
        onClick={() => setActiveRegion(isActive ? undefined : id)}
        aria-label="Change this region by selecting"
        aria-pressed={isActive}
      >
        <IconWand size={16} />
      </ActionIcon>
    </Tooltip>
  )
}

type EditableNameProps = { name: string; onChange: (name: string) => void }

/** A click changes it; Enter, or a click elsewhere, confirms, and Escape cancels */
const EditableName = ({ name, onChange }: EditableNameProps) => {
  const [isEditing, setIsEditing] = useState(false)
  if (!isEditing)
    return (
      <UnstyledButton
        flex={1}
        miw={0}
        title={`${name}\nClick to rename`}
        style={{ cursor: 'text' }}
        onClick={() => setIsEditing(true)}
      >
        {/* What makes it different from the others is at the end */}
        <Text size="sm" fw={500} lineClamp={4} className={classes.name}>
          {name}
        </Text>
      </UnstyledButton>
    )
  return (
    <TextInput
      flex={1}
      size="xs"
      autoFocus
      defaultValue={name}
      aria-label="Name of the region"
      onFocus={({ currentTarget }) => currentTarget.select()}
      onBlur={({ currentTarget }) => {
        const value = currentTarget.value.trim()
        if (value && value !== name) onChange(value)
        setIsEditing(false)
      }}
      onKeyDown={({ key, currentTarget }) => {
        if (key === 'Escape') currentTarget.value = name
        if (key === 'Escape' || key === 'Enter') currentTarget.blur()
      }}
    />
  )
}

type ImageCardProps = ImageSettingsProps & { onRemove: () => void }

const ImageCard = ({ onRemove, ...settings }: ImageCardProps) => {
  const { item, onChange } = settings
  const [opened, { toggle }] = useDisclosure(false)
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id })
  return (
    <Box
      ref={setNodeRef}
      className={classes.card}
      data-dragging={isDragging || undefined}
      data-hidden={!item.visible || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <Group gap={4} wrap="nowrap">
        <Box
          ref={setActivatorNodeRef}
          className={classes.handle}
          {...attributes}
          {...listeners}
          aria-label={`Move ${item.name}`}
        >
          <IconGripVertical size={16} />
        </Box>
        {item.region ? (
          <EditableName
            name={item.name}
            onChange={(name) => onChange({ ...item, name, hasOwnName: true })}
          />
        ) : (
          <Text size="sm" fw={500} flex={1} truncate className={classes.name}>
            {item.name}
          </Text>
        )}
        {item.region && <SelectionButton id={item.id} />}
        <Tooltip label="Remove">
          <ActionIcon
            variant="subtle"
            color="gray"
            onClick={onRemove}
            aria-label={`Remove ${item.name}`}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Tooltip>
        <VisibilityButton
          visible={item.visible}
          onChange={(visible) => onChange({ ...item, visible })}
        />
        <ActionIcon
          variant="subtle"
          color="gray"
          onClick={toggle}
          aria-label={opened ? 'Fewer options' : 'More options'}
        >
          <IconChevronDown
            size={16}
            style={{ transform: opened ? 'rotate(180deg)' : undefined }}
          />
        </ActionIcon>
      </Group>
      <Collapse expanded={opened}>
        <Box className={classes.panel}>
          <ImageSettings {...settings} />
        </Box>
      </Collapse>
    </Box>
  )
}
