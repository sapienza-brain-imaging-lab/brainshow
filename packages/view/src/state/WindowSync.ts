import {
  type BrainImage,
  type BrainPosition,
  locate,
  type ShownImage,
  type Store
} from '@brainshow/data'
import {
  PositionContext,
  RegionsContext,
  useCachedResult,
  useCatalog,
  useShared
} from '@brainshow/data/react'
import {
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef
} from 'react'
import {
  applyRegionChanges,
  describeRegion,
  getRegionChanges,
  type RegionChanges
} from './regionChanges'

/** Received from the other windows of the app, in the same browser */
type Message =
  | { type: 'hello' | 'here' | 'bye'; from: string }
  | { type: 'location'; from: string; position: BrainPosition }
  | ({ type: 'regions'; from: string } & RegionChanges)

/** What a window can share with the other windows of the app */
export type WindowLinkKey = 'location' | 'regions'

export type WindowLinks = Record<WindowLinkKey, boolean>

export type WindowSyncProps = {
  links: WindowLinks
  /** How many other windows are open */
  onPeers?: (peers: number) => void
}

/**
 * Shares the position and the regions of the nearest contexts with the other windows
 * and tabs of the app open in the same browser, if both sides link them. Only the
 * changes made here are sent, so that messages do not bounce between windows. What
 * cannot be shown here is ignored: positions tell their spaces, and regions their
 * names.
 */
export const WindowSync = ({ links, onPeers }: WindowSyncProps) => {
  const catalog = useCatalog()
  const position = useContext(PositionContext)
  const regions = useContext(RegionsContext)
  const [items] = useShared(RegionsContext)
  const sendRef =
    useRef<(message: DistributiveOmit<Message, 'from'>) => void>(undefined)
  /** The options that come from other windows, not to be sent back */
  const received = useRef(new WeakMap<BrainImage, string>())

  const isReceiving = useRef(false)
  const latest = useRef({ links, catalog, onPeers })
  latest.current = { links, catalog, onPeers }

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const id = crypto.randomUUID()
    const current = new BroadcastChannel('brainshow')
    const post = (message: Message) => current.postMessage(message)
    const receive = <T>(store: Store<T>, value: T) => {
      isReceiving.current = true
      store.set(value)
      isReceiving.current = false
    }
    const receivePosition = (partial: BrainPosition) => {
      const { catalog } = latest.current
      const { space, topology } = catalog
      const { points, vertices } = locate(catalog, partial)
      const isKnown =
        (space && points[space]) || (topology && vertices[topology])
      if (isKnown) receive(position, { points, vertices })
    }
    const receiveRegions = (changes: RegionChanges) =>
      receive(
        regions,
        applyRegionChanges(
          latest.current.catalog,
          regions.get(),
          changes,
          (image, render) => received.current.set(image, JSON.stringify(render))
        )
      )
    const peers = new Set<string>()
    const add = (from: string) => {
      peers.add(from)
      latest.current.onPeers?.(peers.size)
    }
    current.onmessage = ({ data }: MessageEvent<Message>) => {
      const { links } = latest.current
      switch (data.type) {
        case 'hello':
          add(data.from)
          post({ type: 'here', from: id })
          break
        case 'here':
          add(data.from)
          break
        case 'bye':
          peers.delete(data.from)
          latest.current.onPeers?.(peers.size)
          break
        case 'location':
          if (links.location) receivePosition(data.position)
          break
        case 'regions':
          if (links.regions) receiveRegions(data)
          break
      }
    }
    post({ type: 'hello', from: id })
    const bye = () => post({ type: 'bye', from: id })
    window.addEventListener('pagehide', bye)
    sendRef.current = (message) => post({ ...message, from: id } as Message)
    return () => {
      bye()
      window.removeEventListener('pagehide', bye)
      current.close()
      sendRef.current = undefined
    }
  }, [position, regions])

  const sendRegions = useCallback((changes: RegionChanges) => {
    if (!latest.current.links.regions) return
    if (changes.changed.length + changes.removed.length === 0) return
    sendRef.current?.({ type: 'regions', ...changes })
  }, [])

  useEffect(
    () =>
      position.subscribe(() => {
        const current = position.get()
        if (current && !isReceiving.current && latest.current.links.location)
          sendRef.current?.({ type: 'location', position: current })
      }),
    [position]
  )
  useEffect(() => {
    let before = regions.get()
    return regions.subscribe(() => {
      const after = regions.get()
      if (!isReceiving.current) sendRegions(getRegionChanges(before, after))
      before = after
    })
  }, [regions, sendRegions])

  /** Tells how a region is shown now, unless another window has decided it */
  const sendOptions = (item: ShownImage, options: string) => {
    if (!item.region && options !== received.current.get(item.image))
      sendRegions({ changed: [describeRegion(item)], removed: [] })
  }
  return items.map((item) =>
    createElement(RegionWatcher, {
      key: item.id,
      item,
      onChange: (options) => sendOptions(item, options)
    })
  )
}

type RegionWatcherProps = {
  item: ShownImage
  /** Called with the new options, as text */
  onChange: (options: string) => void
}

/** Notices when the options of a region change, after they have been set */
const RegionWatcher = ({ item, onChange }: RegionWatcherProps) => {
  const render = useCachedResult(item.image)?.render
  // The range of a map is only known after loading it
  const isReady = render?.layer === 'region' && (render.atlas || !!render.range)
  const options = isReady ? JSON.stringify(render) : undefined
  const last = useRef<string>(undefined)
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => {
    if (options === undefined || options === last.current) return
    const isFirst = last.current === undefined
    last.current = options
    if (!isFirst) latest.current(options)
  }, [options])
  return null
}

type DistributiveOmit<T, K extends keyof T> = T extends unknown
  ? Omit<T, K>
  : never
