import { getImageId, type ImageMenu } from '@brainshow/data'
import { ActionIcon, Menu, Tooltip } from '@mantine/core'
import { IconTag } from '@tabler/icons-react'
import { Fragment } from 'react'
import { Check } from '../ImageMenuItems'
import { classes } from './styles'

type AtlasMenuProps = {
  atlases: ImageMenu
  selected?: string
  /** Null if places are not to be named */
  onSelect: (id: string | null) => void
}

/** Chooses the atlas that names the places of a table */
export const AtlasMenu = ({ atlases, selected, onSelect }: AtlasMenuProps) => {
  const isActive = selected !== undefined
  const createItem = (name: string, id?: string) => (
    <Menu.Item
      key={id ?? ''}
      role="menuitemradio"
      aria-checked={id === selected}
      leftSection={<Check checked={id === selected} />}
      onClick={() => onSelect(id ?? null)}
    >
      {name}
    </Menu.Item>
  )
  return (
    <Menu position="top-end" shadow="md" withinPortal>
      <Menu.Target>
        <Tooltip label="Names of the structures">
          <ActionIcon
            variant={isActive ? 'light' : 'subtle'}
            color={isActive ? 'blue' : 'gray'}
            aria-label="Names of the structures"
          >
            <IconTag size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown className={classes.menu}>
        {createItem('Without an atlas')}
        {atlases.map(({ name, images }) => (
          <Fragment key={name}>
            <Menu.Divider />
            <Menu.Label>{name}</Menu.Label>
            {images.map(({ name, image }) =>
              createItem(name, getImageId(image))
            )}
          </Fragment>
        ))}
      </Menu.Dropdown>
    </Menu>
  )
}
