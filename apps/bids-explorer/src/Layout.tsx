import { type Dataset, useAuth } from '@brainshow/bids/client'
import { LoginButton } from '@brainshow/bids/ui'
import {
  AppShell,
  Box,
  Burger,
  Button,
  Group,
  NavLink,
  ScrollArea,
  Text,
  Title
} from '@mantine/core'
import { useDisclosure, useLocalStorage } from '@mantine/hooks'
import {
  IconBrain,
  IconCalendar,
  IconChartLine,
  IconDatabase,
  IconExternalLink,
  IconInfoCircle,
  IconPhoto,
  IconSettings,
  IconUsers
} from '@tabler/icons-react'
import { Link, Outlet, useLocation, useMatch } from 'react-router'
import { getBrainShowUrl } from './brainshow'

/** Some of them need an extension of the server */
const allPages = [
  { path: 'subjects', label: 'Subjects', Icon: IconUsers },
  { path: 'sessions', label: 'Sessions', Icon: IconCalendar },
  { path: 'images', label: 'Images', Icon: IconPhoto },
  { path: 'surfaces', label: 'Surfaces', Icon: IconBrain },
  {
    path: 'glms',
    label: 'GLMs',
    Icon: IconChartLine,
    extension: 'glm'
  }
]

const getPath = (datasetId: string, page = '') =>
  `/datasets/${datasetId}${page && `/${page}`}`

/**
 * On small screens, a menu contains all the pages of each dataset. On large
 * ones, the sidebar only contains datasets, and their pages are in the header.
 */
const breakpoint = 'lg'

type LayoutProps = { datasets: Dataset[] }

export const Layout = ({ datasets }: LayoutProps) => {
  const [menuOpened, { toggle: toggleMenu, close }] = useDisclosure()
  const [sidebarOpened, setSidebarOpened] = useLocalStorage({
    key: 'bids-explorer-sidebar',
    defaultValue: true,
    getInitialValueInEffect: false
  })
  const { pathname } = useLocation()
  const params = useMatch('/datasets/:datasetId/:page?/*')?.params
  const dataset = datasets.find(({ id }) => id === params?.datasetId)
  const isCurrent = (datasetId: string, page = '') =>
    datasetId === params?.datasetId && page === (params.page ?? '')
  const { canManage, viewerUrl, extensions } = useAuth()
  const pages = allPages.filter(
    ({ extension }) => !extension || extensions.includes(extension)
  )
  const views = [{ path: '', label: 'Dataset', Icon: IconInfoCircle }, ...pages]

  return (
    <AppShell
      header={{ height: 56 }}
      navbar={{
        width: 260,
        breakpoint,
        collapsed: { mobile: !menuOpened, desktop: !sidebarOpened }
      }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap" miw={0}>
            <Burger
              opened={menuOpened}
              onClick={toggleMenu}
              hiddenFrom={breakpoint}
              size="sm"
              aria-label="Toggle navigation"
            />
            <Burger
              opened={sidebarOpened}
              onClick={() => setSidebarOpened(!sidebarOpened)}
              visibleFrom={breakpoint}
              size="sm"
              aria-label="Toggle sidebar"
              aria-expanded={sidebarOpened}
            />
            <Title order={1} size="h4" style={{ whiteSpace: 'nowrap' }}>
              BIDS explorer
            </Title>
            {dataset && !sidebarOpened && (
              <Text c="dimmed" truncate maw={200} visibleFrom={breakpoint}>
                {dataset.name}
              </Text>
            )}
          </Group>
          {dataset && (
            <Group
              component="nav"
              aria-label="Dataset"
              gap={4}
              wrap="nowrap"
              visibleFrom={breakpoint}
            >
              {views.map(({ path, label, Icon }) => {
                const isShown = isCurrent(dataset.id, path)
                return (
                  <Button
                    key={path}
                    component={Link}
                    to={getPath(dataset.id, path)}
                    variant={isShown ? 'light' : 'subtle'}
                    color={isShown ? undefined : 'gray'}
                    aria-current={isShown ? 'page' : undefined}
                    size="sm"
                    px="sm"
                  >
                    <Box component={Icon} size={18} mr={8} visibleFrom="xl" />
                    {label}
                  </Button>
                )
              })}
              {viewerUrl && (
                <Button
                  component="a"
                  href={getBrainShowUrl(viewerUrl, dataset.id)}
                  target="_blank"
                  size="sm"
                  px="sm"
                  ml="xs"
                  rightSection={<IconExternalLink size={16} />}
                >
                  Open BrainShow
                </Button>
              )}
            </Group>
          )}
          <LoginButton />
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="xs">
        <AppShell.Section grow component={ScrollArea} hiddenFrom={breakpoint}>
          {datasets.map(({ id, name }) => (
            <div key={id}>
              <NavLink
                component={Link}
                to={getPath(id)}
                label={name}
                leftSection={<IconDatabase size={18} />}
                active={isCurrent(id)}
                onClick={close}
              />
              {pages.map(({ path, label, Icon }) => (
                <NavLink
                  key={path}
                  component={Link}
                  to={getPath(id, path)}
                  label={label}
                  leftSection={<Icon size={18} />}
                  active={isCurrent(id, path)}
                  onClick={close}
                  pl="xl"
                />
              ))}
              {viewerUrl && (
                <NavLink
                  component="a"
                  href={getBrainShowUrl(viewerUrl, id)}
                  target="_blank"
                  label="Open BrainShow"
                  leftSection={<IconExternalLink size={18} />}
                  onClick={close}
                  pl="xl"
                />
              )}
            </div>
          ))}
        </AppShell.Section>
        <AppShell.Section grow component={ScrollArea} visibleFrom={breakpoint}>
          {datasets.map(({ id, name }) => (
            <NavLink
              key={id}
              component={Link}
              // The same page of the other dataset
              to={getPath(id, dataset && params?.page)}
              label={name}
              leftSection={<IconDatabase size={18} />}
              active={id === dataset?.id}
            />
          ))}
        </AppShell.Section>
        {canManage && (
          <AppShell.Section>
            <NavLink
              component={Link}
              to="/datasets"
              label="Manage datasets"
              leftSection={<IconSettings size={18} />}
              active={pathname === '/datasets'}
              onClick={close}
            />
          </AppShell.Section>
        )}
      </AppShell.Navbar>

      <AppShell.Main>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  )
}
