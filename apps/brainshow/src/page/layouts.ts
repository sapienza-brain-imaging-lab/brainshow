import { createStores, getCamera } from '@brainshow/view'
import type { SliceView, SurfaceView, View } from './views'

export type LayoutName = 'surface' | 'split' | 'slices' | 'surface+slices'

export const layouts: { value: LayoutName; label: string }[] = [
  { value: 'surface', label: 'Single surface panel' },
  { value: 'split', label: 'Split surface panels' },
  { value: 'slices', label: 'Orthogonal slices' },
  { value: 'surface+slices', label: 'Surface + slices' }
]

let lastId = 0
export const newViewId = () => `view-${++lastId}`

/** The views of each layout, in rows: they share everything with the window */
export const createLayout = (name: LayoutName): View[][] => {
  const common = () => ({ id: newViewId(), unlinked: [], own: {} })
  const surface = (changes: Partial<SurfaceView> = {}): SurfaceView => ({
    ...common(),
    kind: 'surface',
    hemisphere: 'left',
    ...changes
  })
  // Otherwise, they would be the same as the lateral ones
  const medial = (): Partial<SurfaceView> => ({
    unlinked: ['viewpoint'],
    own: createStores({ camera: getCamera('medial') })
  })
  const slices = () =>
    (['sagittal', 'coronal', 'axial'] as const).map(
      (orientation): SliceView => ({ ...common(), kind: 'slice', orientation })
    )
  switch (name) {
    case 'surface':
      return [[surface({ hemisphere: 'both' })]]
    case 'split':
      return [
        [surface(), surface({ hemisphere: 'right' })],
        [surface(medial()), surface({ hemisphere: 'right', ...medial() })]
      ]
    case 'slices':
      return [slices()]
    case 'surface+slices':
      return [[surface(), surface({ hemisphere: 'right' })], slices()]
  }
}
