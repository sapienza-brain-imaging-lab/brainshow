import type { BrainPosition, ShownImage } from '@brainshow/data'
import {
  OverlaysContext,
  RegionsContext,
  useBrainshowClient,
  useImagesData,
  useShared
} from '@brainshow/data/react'
import { useContext } from 'react'
import type { SelectionOptions } from '#/view'
import { ActiveRegionContext } from '../components/contexts'
import { selectCluster } from './selectCluster'
import { useNamingAtlases } from './useNamingAtlases'

/** What has just been selected */
export type Selected = {
  position: BrainPosition
  /** Where it was selected */
  overlay: ShownImage
  /** Only a basin, instead of the cluster */
  part: boolean
}

/** Called with the ID of the region */
export type OnSelected = (region: string, selected: Selected) => void

/**
 * Selects the cluster at a position, or its basin, in an overlay: by default, in
 * the first one that is visible. It becomes a region, or changes the one of the
 * nearest ActiveRegionContext, whose ID is given to `onSelected`. If it is not
 * possible, it tells why.
 */
export function useSelection(onSelected?: OnSelected) {
  const client = useBrainshowClient()
  const [overlays] = useShared(OverlaysContext)
  const regions = useContext(RegionsContext)
  const activeRegion = useContext(ActiveRegionContext)
  const getAtlas = useNamingAtlases()
  // Before something is selected, as they give its name
  const atlases = overlays.flatMap((item) => getAtlas(item).image ?? [])
  useImagesData(
    [...new Set(atlases)],
    [...new Set(overlays.flatMap(({ meshes }) => meshes))]
  )
  return (
    position: BrainPosition,
    options: SelectionOptions,
    overlay?: ShownImage
  ) => {
    const result = selectCluster(
      client,
      { overlays, regions: regions.get() },
      position,
      {
        ...options,
        activeRegion: activeRegion.get(),
        overlay,
        getAtlas: (item) => getAtlas(item).image
      }
    )
    if ('problem' in result) return result.problem
    regions.set(result.regions)
    activeRegion.set(result.activeRegion)
    onSelected?.(result.activeRegion, {
      position,
      overlay: result.overlay,
      part: options.part
    })
    return
  }
}
