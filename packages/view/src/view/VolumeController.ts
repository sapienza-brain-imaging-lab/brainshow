import {
  type BrainImage,
  type BrainMeshData,
  getVolumeMaps,
  type ShownMap,
  type VolumeData
} from '@brainshow/data'
import { arrayEqual } from './arrayEqual'
import { getLayers } from './layers'
import type { Niivue } from './PanelController'
import { VolumeLayer } from './VolumeLayer'

export class VolumeController {
  private maps: ShownMap<VolumeData>[] = []
  /** The one of the slices */
  space = ''
  private readonly layers = new WeakMap<VolumeData, VolumeLayer>()
  /** The borders of the maps that have one */
  private readonly borders = new WeakMap<VolumeData, VolumeLayer>()

  constructor(private readonly niivue: Niivue) {}

  /** Without a volume, which tells the space of the slices, nothing is shown */
  set(images: BrainImage[], fiducials: BrainMeshData[]) {
    const [first] = getLayers(images, (data) => (data.volume ? [data] : []))
    this.space = first?.map.file.space ?? ''
    const layers = first
      ? getLayers(images, (data) => getVolumeMaps(data, this.space, fiducials))
      : []
    const maps = layers.map(({ map }) => map)
    if (arrayEqual(maps, this.maps)) return false
    this.maps = maps
    // Whatever its layer, nothing is below the first one
    this.niivue.volumes = layers.flatMap(({ map, layer }, i) => {
      const shown = getVolumeLayer(this.layers, map).update(
        map,
        i === 0 ? 'background' : layer
      )
      const hasBorder =
        i > 0 && map.render.outline !== 'none' && !map.data.colormapLabel
      return hasBorder
        ? [shown, getVolumeLayer(this.borders, map).updateBorder(map, layer)]
        : [shown]
    })
    this.niivue.back = this.niivue.volumes[0]
    this.niivue.overlays = this.niivue.volumes.slice(1)
    return true
  }
}

function getVolumeLayer(
  layers: WeakMap<VolumeData, VolumeLayer>,
  { data }: ShownMap<VolumeData>
) {
  let layer = layers.get(data)
  if (!layer) {
    layer = new VolumeLayer(data)
    layers.set(data, layer)
  }
  return layer
}
