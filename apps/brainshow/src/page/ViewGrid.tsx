import {
  type OnSelected,
  type Stores,
  StoresProvider,
  useSelection
} from '@brainshow/view'
import { BrainView, SubMenu } from '@brainshow/view/ui'
import { Menu } from '@mantine/core'
import { IconRestore } from '@tabler/icons-react'
import { Check } from './Check'
import classes from './page.module.css'
import { getLinks, getStores, toggleLink, type View } from './views'

type ViewGridProps = {
  rows: View[][]
  /** Those of the window: each view has others for what it does not share */
  stores: Stores
  onChange: (view: View) => void
  onRestore: (view: View) => void
  onSelected: OnSelected
}

/** Views in rows; each row shares the height equally */
export const ViewGrid = ({ rows, stores, ...props }: ViewGridProps) => (
  <div className={classes.grid}>
    {rows.map((row) => (
      <div key={row.map(({ id }) => id).join()} className={classes.row}>
        {row.map((view) => (
          <div key={view.id} className={classes.cell}>
            <StoresProvider stores={getStores(stores, view)}>
              <WindowView view={view} shared={stores} {...props} />
            </StoresProvider>
          </div>
        ))}
      </div>
    ))}
  </div>
)

type WindowViewProps = Pick<
  ViewGridProps,
  'onChange' | 'onRestore' | 'onSelected'
> & {
  view: View
  shared: Stores
}

/** A view that can stop sharing something with the window */
const WindowView = ({
  view,
  shared,
  onChange,
  onRestore,
  onSelected
}: WindowViewProps) => {
  const select = useSelection((region, selected) => {
    // As a click, so that the tables also show it
    getStores(shared, view).position.set(selected.position)
    onSelected(region, selected)
  })
  return (
    <BrainView
      view={view}
      onChange={(shape) => onChange({ ...view, ...shape } as View)}
      onSelect={select}
      menuItems={
        <>
          <Menu.Item
            leftSection={<IconRestore size={14} />}
            onClick={() => onRestore(view)}
          >
            Restore view
          </Menu.Item>
          <Menu.Divider />
          <SubMenu label="Links">
            <Menu.Label>Shared with the window</Menu.Label>
            {getLinks(view.kind).map(({ key, label }) => {
              const isLinked = !view.unlinked.includes(key)
              return (
                <Menu.Item
                  key={key}
                  role="menuitemcheckbox"
                  aria-checked={isLinked}
                  leftSection={<Check checked={isLinked} />}
                  closeMenuOnClick={false}
                  onClick={() => onChange(toggleLink(view, key, shared))}
                >
                  {label}
                </Menu.Item>
              )
            })}
          </SubMenu>
        </>
      }
    />
  )
}
