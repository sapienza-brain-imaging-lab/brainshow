import type { BrainImage } from '@brainshow/data'
import { isContrast, type SpmThreshold } from './types'

/** The usual ones: images have no threshold, unless they are given one */
export const defaultSpmThreshold: SpmThreshold = {
  heightThresholdP: 0.001,
  heightThresholdType: 'unc',
  extentThresholdP: 0.05,
  extentThresholdType: 'FDR'
}

/**
 * Whether an image is the statistic of a contrast, once it has been loaded. The
 * same metadata are also given to other maps: the property `statisticalTest`
 * tells what they are, e.g. "effect".
 */
export const isStatistic = ({ file }: BrainImage) => {
  const { statisticalTest } = file.properties
  return (
    isContrast(file.metadata) &&
    (!statisticalTest || /^[tf]$/i.test(statisticalTest))
  )
}
