import type { BrainMap, BrainMapData } from "./map"

export interface Threshold {
  readonly heightThreshold?: number
  readonly extentThreshold?: number
}

/** How the thresholds of an image are computed: load hooks can replace it */
export interface Thresholder {
  heightThresholdChanged(
    oldThreshold: Threshold,
    newThreshold: Threshold,
  ): boolean
  extentThresholdChanged(
    oldThreshold: Threshold,
    newThreshold: Threshold,
  ): boolean
  mapThresholder: (map: BrainMap) => MapThresholder
}

/**
 * All the maps of an image are loaded before computing their height thresholds,
 * and these are all applied before computing the extent thresholds: each can
 * depend on the other maps.
 */
export interface MapThresholder {
  /** Adds its own functions to a map: called whenever the map is replaced */
  extendMap?(map: BrainMap): void
  computeHeightThreshold(data: BrainMapData, threshold: Threshold): number
  computeExtentThreshold(data: BrainMapData, threshold: Threshold): number
}

class DefaultThresholder implements Thresholder {
  heightThresholdChanged(oldThreshold: Threshold, newThreshold: Threshold) {
    return (
      (oldThreshold.heightThreshold ?? -Infinity) !==
      (newThreshold.heightThreshold ?? -Infinity)
    )
  }

  extentThresholdChanged(oldThreshold: Threshold, newThreshold: Threshold) {
    return (
      (oldThreshold.extentThreshold ?? 0) !==
      (newThreshold.extentThreshold ?? 0)
    )
  }

  mapThresholder() {
    return new DefaultMapThresholder()
  }
}

class DefaultMapThresholder implements MapThresholder {
  computeHeightThreshold(_data: BrainMapData, threshold: Threshold) {
    return threshold.heightThreshold ?? -Infinity
  }

  computeExtentThreshold(_data: BrainMapData, threshold: Threshold) {
    return threshold.extentThreshold ?? 0
  }
}

export const defaultThresholder: Thresholder = new DefaultThresholder()
