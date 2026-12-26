import {
  type BrainPosition,
  createStore,
  type ShownImage,
  type Store
} from '@brainshow/data'
import {
  OverlaysContext,
  PositionContext,
  RegionsContext,
  type StoreContext,
  SurfaceContext,
  SurfaceTypeContext,
  VolumeContext
} from '@brainshow/data/react'
import { createElement, type ReactNode } from 'react'
import {
  CameraContext,
  SliceRollsContext,
  SliceZoomContext,
  SurfaceZoomContext
} from '#/react/components/contexts'
import type { Angles, MeshPanZoom, PanZoom, SliceRolls } from '#/view'

/** What is shown, and how: by the whole window, or by a view */
export type SharedValues = {
  volume: ShownImage | undefined
  surface: ShownImage | undefined
  overlays: ShownImage[]
  regions: ShownImage[]
  surfaceType: string
  position: BrainPosition | undefined
  camera: Angles
  sliceRolls: SliceRolls
  surfaceZoom: MeshPanZoom
  sliceZoom: PanZoom
}

export type SharedName = keyof SharedValues

/** Where each parameter is shared: see their descriptions */
const contexts: {
  [K in SharedName]: StoreContext<SharedValues[K]>
} = {
  volume: VolumeContext,
  surface: SurfaceContext,
  overlays: OverlaysContext,
  regions: RegionsContext,
  surfaceType: SurfaceTypeContext,
  position: PositionContext,
  camera: CameraContext,
  sliceRolls: SliceRollsContext,
  surfaceZoom: SurfaceZoomContext,
  sliceZoom: SliceZoomContext
}

const names = Object.keys(contexts) as SharedName[]

export type Stores = { [K in SharedName]: Store<SharedValues[K]> }

/** A store for each value */
export const createStores = <T extends Partial<SharedValues>>(values: T) =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, createStore(value)])
  ) as { [K in keyof T & SharedName]: Stores[K] }

/** The current value of each store */
export const getValues = <T extends Partial<Stores>>(stores: T) =>
  Object.fromEntries(
    Object.entries(stores).map(([name, store]) => [name, store.get()])
  ) as { [K in keyof T & SharedName]: SharedValues[K] }

type StoresProviderProps = { stores: Stores; children?: ReactNode }

/** Shares all of them with the components inside it */
export const StoresProvider = ({ stores, children }: StoresProviderProps) =>
  names.reduce<ReactNode>(
    (inner, name) =>
      createElement(
        contexts[name] as StoreContext<unknown>,
        { value: stores[name] as Store<unknown> },
        inner
      ),
    children
  )
