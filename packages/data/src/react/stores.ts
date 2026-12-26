import {
  type Context,
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useState,
  useSyncExternalStore
} from 'react'
import type { Catalog, ShownImage } from '#/catalog'
import { createStore, type Store } from '#/core'
import type { BrainPosition } from '#/meshes'

/** The value of a store, and how to change it */
export function useStore<T>(store: Store<T>): [T, Store<T>['set']] {
  const value = useSyncExternalStore(store.subscribe, store.get, store.get)
  return [value, store.set]
}

/** Where the components inside the same provider share a value: the nearest one */
export type StoreContext<T> = Context<Store<T>>

/** Outside of any provider, the whole page shares a value */
export const createStoreContext = <T>(initial: T): StoreContext<T> =>
  createContext(createStore(initial))

/**
 * The shared value, and how to change it. To do it without following its changes,
 * `useContext()` gives the store.
 */
export const useShared = <T>(context: StoreContext<T>) =>
  useStore(useContext(context))

export type SharedProviderProps<T> = {
  context: StoreContext<T>
  initial: T
  children?: ReactNode
}

/** For a value that is only shared inside it */
export function SharedProvider<T>({
  context,
  initial,
  children
}: SharedProviderProps<T>) {
  const [value] = useState(() => createStore(initial))
  return createElement(context, { value }, children)
}

/** The crosshair: missing until a point is chosen, as slices start from the origin */
export const PositionContext = createStoreContext<BrainPosition | undefined>(
  undefined
)
/** Where the pointer is, for the views that tell it */
export const HoverContext = createStoreContext<BrainPosition | undefined>(
  undefined
)

/** The image behind the slices */
export const VolumeContext = createStoreContext<ShownImage | undefined>(
  undefined
)
/** The one on the surfaces */
export const SurfaceContext = createStoreContext<ShownImage | undefined>(
  undefined
)
/** The first one is on top */
export const OverlaysContext = createStoreContext<ShownImage[]>([])
/** They cover the overlays. The first one is on top */
export const RegionsContext = createStoreContext<ShownImage[]>([])
/** E.g. "inflated": see `findSurface()` */
export const SurfaceTypeContext = createStoreContext('inflated')

const CatalogContext = createContext<Catalog>({
  images: [],
  meshes: [],
  fiducials: []
})

export type CatalogProviderProps = { catalog: Catalog; children?: ReactNode }

/** What can be shown, which the app chooses */
export const CatalogProvider = ({ catalog, children }: CatalogProviderProps) =>
  createElement(CatalogContext, { value: catalog }, children)

export const useCatalog = () => useContext(CatalogContext)
