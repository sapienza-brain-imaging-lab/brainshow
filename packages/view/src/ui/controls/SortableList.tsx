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
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Box } from '@mantine/core'
import { IconGripVertical } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { classes, Styles } from './styles'

export type SortableListProps = {
  /** Of its items, in order */
  ids: string[]
  /** Called when an item is dropped in the place of another one */
  onMove: (from: number, to: number) => void
  /** A SortableItem for each ID */
  children: ReactNode
}

/** Its items can be dragged, also with the keyboard */
export const SortableList = ({ ids, onMove, children }: SortableListProps) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  )
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    onMove(ids.indexOf(`${active.id}`), ids.indexOf(`${over.id}`))
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={onDragEnd}
    >
      <Styles />
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}

export type SortableItemProps = {
  id: string
  name: string
  /** Its name is dimmed */
  isHidden?: boolean
  /** Receives what the item is dragged with */
  children: (handle: ReactNode) => ReactNode
}

export const SortableItem = ({
  id,
  name,
  isHidden,
  children
}: SortableItemProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id })
  return (
    <Box
      ref={setNodeRef}
      className={classes.card}
      data-dragging={isDragging || undefined}
      data-hidden={isHidden || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {children(
        <Box
          ref={setActivatorNodeRef}
          className={classes.handle}
          {...attributes}
          {...listeners}
          aria-label={`Move ${name}`}
        >
          <IconGripVertical size={16} />
        </Box>
      )}
    </Box>
  )
}
