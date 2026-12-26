import type { ImageLoadHook } from '@brainshow/data'
import { SpmThresholder } from './thresholder'
import { isContrast } from './types'

/**
 * The thresholds of the maps with a contrast of SPM in their metadata can be
 * probabilities (SpmThreshold). Those that would be backgrounds are overlays,
 * while regions remain so. It must follow the hooks that add the contrast.
 */
export const spmHook: ImageLoadHook = (image) => {
  const { metadata } = image.file
  if (image.render.atlas || !isContrast(metadata)) return
  image.thresholder = new SpmThresholder(metadata)
  if (image.render.layer === 'background') return { layer: 'overlay' }
}
