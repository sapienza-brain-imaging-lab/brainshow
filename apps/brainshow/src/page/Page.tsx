import {
  type BrainImage,
  type BrainPosition,
  type Catalog,
  createStore,
  findSurface,
  getImageId,
  isAtlas,
  locate,
  type ShownImage
} from '@brainshow/data'
import {
  CatalogProvider,
  SharedProvider,
  useMeshesData,
  useStore
} from '@brainshow/data/react'
import { isStatistic } from '@brainshow/spm'
import {
  SpmImageControls,
  StatsPanel,
  type StatsPanelProps
} from '@brainshow/spm/ui'
import {
  ActiveRegionContext,
  defaultCamera,
  defaultSliceRolls,
  defaultSliceZoom,
  defaultSurfaceZoom,
  type NamingAtlasChoice,
  NamingAtlasContext,
  type OnSelected,
  StoresProvider,
  type WindowLinks,
  WindowSync
} from '@brainshow/view'
import { type ImageTableProps, ImageTables, Sidebar } from '@brainshow/view/ui'
import { Alert, AppShell } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { type ReactNode, useEffect, useState } from 'react'
import { Header } from './Header'
import { createLayout, type LayoutName } from './layouts'
import { ModelSignal } from './ModelSignal'
import { type LeftWindow, moveWindow } from './moved'
import classes from './page.module.css'
import { encodeWindow, restoreWindow, saveWindow } from './saved'
import {
  getCameraTowards,
  getLayoutViews,
  getTableViews,
  type OpenedTable,
  selectViews
} from './table'
import type { RequestedWindow } from './useSavedWindow'
import { ViewGrid } from './ViewGrid'
import type { View, ViewKind } from './views'
import { createWindow, type WindowRequest } from './window'

const noAtlases: NamingAtlasChoice = {}

/** It has both kinds of views */
const spareLayout = 'surface+slices'

export type PageProps = {
  /** Of where the images come from */
  title: string
  catalog: Catalog
  /** Only used at first */
  request?: WindowRequest
  /** Prevails over the request, if there is any text; only used at first */
  saved: RequestedWindow
  /** Of the same dataset: this one is as similar as possible */
  left?: LeftWindow
  /** Called after each change, with what another page needs to be similar */
  onChange?: (window: LeftWindow) => void
  /** Commands to choose the catalog, in the bar at the top */
  selection?: ReactNode
  /**
   * Keeps a window in the history of the browser, and returns its address: its
   * text must go to `saved`
   */
  onShare: (text: string) => string
}

/** Peaks and clusters */
const renderStats = ({
  item,
  tabs,
  onSelect,
  ...props
}: ImageTableProps & Pick<StatsPanelProps, 'shown' | 'onShown'>) => (
  <StatsPanel
    image={item.image}
    meshes={item.meshes}
    name={item.name}
    title={tabs}
    basinFilters={item.basinFilters}
    onSelect={(position, kind, extend) =>
      onSelect(position, { part: kind === 'basin', extend })
    }
    {...props}
  />
)

/**
 * Fills the page with the images of a catalog, in many views, and all the commands
 * to choose what is shown, and how. For another catalog, it needs another key, unless
 * only what is listed in the menus changes.
 */
export const Page = ({
  title,
  catalog,
  request,
  saved,
  left,
  onChange,
  selection,
  onShare
}: PageProps) => {
  const [sidebarOpened, { toggle }] = useDisclosure(true)
  // Without volumes, points are those of the surfaces
  const space = catalog.space ?? catalog.meshes[0]?.file.space ?? ''
  const [moved] = useState(
    () =>
      left && moveWindow(left, catalog, createWindow(catalog, space, request))
  )
  const [initial] = useState(
    () =>
      moved ??
      (saved.content
        ? restoreWindow(catalog, saved.content)
        : { state: createWindow(catalog, space, request) })
  )
  const [warning, setWarning] = useState(
    moved
      ? moved.gone.length > 0 && `Not available here: ${moved.gone.join(', ')}`
      : 'isComplete' in initial
        ? !initial.isComplete && 'Some images of this link are not available.'
        : saved.text !== '' && 'This link is not valid: it may be incomplete.'
  )
  // They never change: only what is in them does
  const { stores } = initial.state
  const [overlays] = useStore(stores.overlays)
  const [regions] = useStore(stores.regions)
  const names = [...overlays, ...regions]
    .filter(({ visible }) => visible)
    .map(({ name }) => name)
    .join(', ')
  // To recognize it in the history of the browser
  useEffect(() => {
    document.title = [names, title, 'BrainShow'].filter(Boolean).join(' · ')
    return () => {
      document.title = 'BrainShow'
    }
  }, [names, title])
  const [layout, setLayout] = useState(initial.state.layout)
  const [rows, setRows] = useState(initial.state.rows)
  const [openedTables, setOpenedTables] = useState<OpenedTable[]>(
    moved?.tables ?? []
  )
  const [frontImage, setFrontImage] = useState(moved?.frontImage)
  /** Where the signal is, instead of the crosshair: the ID of a region */
  const [signalRegion, setSignalRegion] = useState(moved?.signalRegion)
  const [signalOptions, setSignalOptions] = useState(moved?.signalOptions)
  const [namingAtlases] = useState(() =>
    createStore(moved?.namingAtlases ?? noAtlases)
  )
  // A click elsewhere shows the signal there, or in another area of an atlas
  useEffect(
    () =>
      stores.position.subscribe(() => {
        const atlases = stores.regions
          .get()
          .filter(({ image }) => isAtlas(image))
        setSignalRegion((id) =>
          atlases.some((atlas) => atlas.id === id) ? id : undefined
        )
      }),
    [stores]
  )
  // Until its surfaces are loaded, a point of another brain is only a vertex, or
  // the other way around
  const fiducials = useMeshesData(catalog.fiducials)
  useEffect(() => {
    const position = stores.position.get()
    if (!moved || !position || fiducials.length < catalog.fiducials.length)
      return
    const isComplete =
      Object.keys(position.points).length > 0 &&
      Object.keys(position.vertices).length > 0
    if (isComplete) return
    stores.position.set(locate(catalog, position))
    // It has not moved
    setSignalRegion(moved.signalRegion)
  }, [moved, stores, catalog, fiducials])
  // The stores are read later, when it is left
  useEffect(() =>
    onChange?.({
      catalog,
      state: { layout, rows, stores },
      tables: openedTables,
      frontImage,
      signalRegion,
      signalOptions,
      namingAtlases,
      missing: moved?.missing ?? []
    })
  )
  /** Above a table, if the layout has no views of that kind */
  const [spareRows, setSpareRows] = useState(() => createLayout(spareLayout))
  const [windowLinks, setWindowLinks] = useState<WindowLinks>({
    location: true,
    regions: true
  })
  const [peers, setPeers] = useState(0)

  const renderSignal = ({ item, tabs, position, onClose }: ImageTableProps) =>
    item.source && (
      <ModelSignal
        image={item.image}
        meshes={item.meshes}
        source={item.source}
        title={tabs}
        position={position}
        regions={regions}
        region={signalRegion}
        onRegion={setSignalRegion}
        options={signalOptions}
        onOptions={setSignalOptions}
        onClose={onClose}
      />
    )

  const updateTable = (image: BrainImage, changes: Partial<OpenedTable>) =>
    setOpenedTables((tables) =>
      tables.map((table) =>
        table.image === image ? { ...table, ...changes } : table
      )
    )

  // Images may have been removed, here or by a change of the window
  const tables = openedTables.flatMap(({ image, kind, rows = 'clusters' }) => {
    const items = [...overlays, ...regions]
    const item = items.find((item) => item.image === image)
    if (item) {
      // The same image can be both an overlay and a region
      const layer = regions.includes(item) ? 'region' : 'overlay'
      const { name } = item
      const key = `${layer} ${item.id}`
      const render = (props: ImageTableProps) =>
        renderStats({
          ...props,
          shown: rows,
          onShown: (rows) => updateTable(image, { rows })
        })
      return [{ key, name, item, image, kind, render }]
    }
    // Many maps can have the same one
    const map = items.find(({ source }) => source?.image === image)
    if (!map) return []
    const { name } = map.source!
    const key = `signal ${getImageId(image)}`
    return [{ key, name, item: map, image, kind, render: renderSignal }]
  })
  const frontTable =
    tables.find(({ image }) => image === frontImage) ?? tables.at(-1)
  /** Opens the table of an image, or its signal, or brings it to the front */
  const showTable = (
    item: ShownImage,
    image = item.image,
    position = stores.position.get()
  ) => {
    const table = { image, kind: getTableViews(catalog, item, position) }
    setOpenedTables((tables) =>
      tables.some((other) => other.image === image)
        ? tables.map((other) =>
            other.image === image ? { ...other, ...table } : other
          )
        : [...tables, table]
    )
    setFrontImage(image)
    return table.kind
  }
  /** What is selected in the views is also shown in its table, if it is open */
  const onSelected: OnSelected = (region, { overlay: { image }, part }) => {
    setSignalRegion(region)
    if (!frontTable) return
    // The views do not change under the mouse
    const { kind } = frontTable
    updateTable(image, { kind, rows: part ? 'peaks' : 'clusters' })
    const isSignal = frontTable.image === frontTable.item.source?.image
    if (!isSignal && tables.some((table) => table.image === image))
      setFrontImage(image)
  }
  const getRowsAboveTable = (kind: ViewKind) => {
    const selected = selectViews(rows, kind)
    return selected.length > 0 ? selected : selectViews(spareRows, kind)
  }
  /** Moves to what a row of the table is, so that it can be seen */
  const goTo = (item: ShownImage, received: BrainPosition) => {
    const position = locate(catalog, received)
    const kind = showTable(item, item.image, position)
    const camera =
      kind === 'surface' && catalog.topology
        ? getCamera(position, catalog.topology)
        : undefined
    stores.position.set(position)
    if (camera) stores.camera.set(camera)
    return position
  }
  const getCamera = ({ vertices }: BrainPosition, topology: string) => {
    const found = vertices[topology]
    const mesh =
      found &&
      findSurface(catalog.meshes, stores.surfaceType.get(), found.hemisphere)
    const data = mesh?.getData()
    if (!found || !data) return
    const direction = data.getFacingDirection(
      (vertex) => vertex === found.vertex
    )
    const views = getRowsAboveTable('surface').flat()
    return (
      direction && getCameraTowards(stores, views, found.hemisphere, direction)
    )
  }

  const updateView = (id: string, getView: (view: View) => View) => {
    const update = (rows: View[][]) =>
      rows.map((row) =>
        row.map((view) => (view.id === id ? getView(view) : view))
      )
    setRows(update)
    setSpareRows(update)
  }
  const restoreView = ({ id }: View) => {
    // Views are always in the places given by their layout
    const find = (rows: View[][], name: LayoutName) =>
      createLayout(name).flat()[rows.flat().findIndex((view) => view.id === id)]
    const fresh = find(rows, layout) ?? find(spareRows, spareLayout)
    if (!fresh) return
    updateView(id, () => ({ ...fresh, id }))
    if (fresh.kind === 'slice') {
      stores.sliceRolls.set(defaultSliceRolls)
      stores.sliceZoom.set(defaultSliceZoom)
    } else {
      stores.surfaceZoom.set(defaultSurfaceZoom)
      if (!fresh.unlinked.includes('viewpoint'))
        stores.camera.set(defaultCamera)
    }
  }

  const share = async () =>
    onShare(await encodeWindow(saveWindow({ layout, stores, rows })))

  return (
    <CatalogProvider catalog={catalog}>
      <StoresProvider stores={stores}>
        <SharedProvider context={ActiveRegionContext} initial={undefined}>
          <NamingAtlasContext value={namingAtlases}>
            <WindowSync links={windowLinks} onPeers={setPeers} />
            <AppShell
              header={{ height: 52 }}
              navbar={{
                width: 330,
                breakpoint: 'sm',
                collapsed: { mobile: !sidebarOpened, desktop: !sidebarOpened }
              }}
              padding={0}
            >
              <AppShell.Header>
                <Header
                  title={title}
                  selection={selection}
                  sidebarOpened={sidebarOpened}
                  onToggleSidebar={toggle}
                  layout={layout}
                  onLayout={(name) => {
                    setLayout(name)
                    setRows(createLayout(name))
                    const kind = getLayoutViews(name)
                    if (kind)
                      setOpenedTables((tables) =>
                        tables.map((table) => ({ ...table, kind }))
                      )
                  }}
                  space={space}
                  windowLinks={windowLinks}
                  onWindowLinks={setWindowLinks}
                  peers={peers}
                  onShare={share}
                />
              </AppShell.Header>
              <AppShell.Navbar>
                <Sidebar
                  renderThreshold={(props) =>
                    // The thresholds of statistics are probabilities, as in SPM
                    isStatistic(props.item.image) && (
                      <SpmImageControls
                        {...props}
                        tableShown={props.item.image === frontTable?.image}
                        onShowTable={() => showTable(props.item)}
                        signalShown={
                          !!frontTable &&
                          props.item.source?.image === frontTable.image
                        }
                        onShowSignal={
                          props.item.source &&
                          (() =>
                            showTable(props.item, props.item.source!.image))
                        }
                      />
                    )
                  }
                />
              </AppShell.Navbar>
              <AppShell.Main
                h="100dvh"
                style={{ display: 'flex', flexDirection: 'column' }}
              >
                {warning && (
                  <Alert
                    color="yellow"
                    withCloseButton
                    onClose={() => setWarning(false)}
                  >
                    {warning}
                  </Alert>
                )}
                <ViewGrid
                  rows={frontTable ? getRowsAboveTable(frontTable.kind) : rows}
                  stores={stores}
                  onChange={(view) => updateView(view.id, () => view)}
                  onRestore={restoreView}
                  onSelected={onSelected}
                />
                {frontTable && (
                  <div className={classes.belowViews}>
                    <ImageTables
                      tables={tables}
                      front={frontTable}
                      onFront={({ item, image }) => showTable(item, image)}
                      onPosition={({ item }, position) => goTo(item, position)}
                      onSelected={setSignalRegion}
                      onClose={({ image }) =>
                        setOpenedTables((tables) =>
                          tables.filter((table) => table.image !== image)
                        )
                      }
                    />
                  </div>
                )}
              </AppShell.Main>
            </AppShell>
          </NamingAtlasContext>
        </SharedProvider>
      </StoresProvider>
    </CatalogProvider>
  )
}
