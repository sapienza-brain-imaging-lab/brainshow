export type Distribution = 'Z' | 'T' | 'X' | 'F'
export type DegreesOfFreedom = [number, number]
export type ThresholdType = 'FWE' | 'FDR' | 'unc'

/** Volumes and surfaces are different search volumes, also in the same file */
export type BySpace = {
  readonly Volume?: number[]
  /** Both hemispheres together */
  readonly Surface?: number[]
}

/**
 * What SPM knows about an image, among its metadata. The first two fields are
 * enough for the uncorrected and FDR thresholds of each element.
 */
export type Contrast = {
  readonly Distribution: 'T' | 'F'
  /** For T, only the second one matters */
  readonly DegreesOfFreedom: DegreesOfFreedom
  /** Number of contrasts in the conjunction: 1, if missing */
  readonly NumberOfContrasts?: number
  /**
   * RESEL counts of the search volume: needed by FWE, topological FDR and
   * clusters
   */
  readonly ReselCounts?: number[] | BySpace
  /** FWHM in voxels or vertices, along each axis: needed by clusters */
  readonly Smoothness?: number[] | BySpace
}

export type SpmThreshold = {
  readonly heightThreshold?: number
  readonly heightThresholdP?: number
  readonly heightThresholdType?: ThresholdType
  readonly extentThreshold?: number
  readonly extentThresholdP?: number
  readonly extentThresholdType?: ThresholdType
}

/** Probabilities are missing if the contrast is not enough to compute them */
export type PeakStat = {
  readonly index: number // voxel or vertex index
  readonly cluster: number // cluster index
  readonly stat: number // T or F value
  readonly Z: number // equivalent Z variate
  readonly pUnc: number // uncorrected p-value
  readonly pFwe?: number // corrected p-value (family-wise error, based on random field theory)
  readonly pFdr: number // corrected p-value (false discovery rate)
  readonly pTopoFdr?: number // corrected p-value (topological false discovery rate)
}

/** Probabilities are missing if the contrast is not enough to compute them */
export type ClusterStat = {
  readonly index: number // cluster index
  readonly size: number // cluster size
  readonly pUnc?: number // uncorrected p-value
  readonly pFwe?: number // corrected p-value (family-wise error, based on random field theory)
  readonly pTopoFdr?: number // corrected p-value (topological false discovery rate)
}

/**
 * The thresholds in a few characters, for the name of a file, e.g.
 * "unc001_clusterFDR05_k10": probabilities are without "0."
 */
export function describeThreshold(
  threshold: SpmThreshold,
  contrast: Contrast
): string {
  const types = getThresholdTypes(contrast)
  const describe = (key: 'height' | 'extent', type: ThresholdType) => {
    const p = threshold[`${key}ThresholdP`]
    return p !== undefined && p < 1 && types[key].includes(type)
      ? `${type}${p === 0 ? 0 : p.toFixed(12).slice(2).replace(/0+$/, '')}`
      : undefined
  }
  const { heightThreshold, extentThreshold = 0 } = threshold
  const height = describe('height', threshold.heightThresholdType ?? 'unc')
  const extent = describe('extent', threshold.extentThresholdType ?? 'FDR')
  return [
    heightThreshold !== undefined &&
      `${contrast.Distribution}${`${heightThreshold}`.replace('.', 'p')}`,
    height,
    extent && `cluster${extent}`,
    extentThreshold > 0 && `k${extentThreshold}`
  ]
    .filter((part) => part)
    .join('_')
}

/** Whether the metadata are those of a map of SPM */
export function isContrast(obj: Record<string, any>): obj is Contrast {
  return (
    ['T', 'F'].includes(obj.Distribution) &&
    isPositiveNumberArray(obj.DegreesOfFreedom) &&
    obj.DegreesOfFreedom.length === 2
  )
}

/** What the random field theory needs; fields that are not valid are missing */
export function getRandomField(contrast: Contrast, space: keyof BySpace) {
  const { NumberOfContrasts } = contrast
  const counts = select(contrast.ReselCounts, space)
  const smoothness = select(contrast.Smoothness, space)
  const R =
    isNumberArray(counts) && counts.some((count) => count > 0)
      ? counts
      : undefined
  return {
    n: isPositiveInteger(NumberOfContrasts) ? NumberOfContrasts : 1,
    R,
    /** From voxels, or vertices, to resels */
    V2R:
      R && isPositiveNumberArray(smoothness)
        ? 1 / smoothness.reduce((p, v) => p * v, 1)
        : undefined
  }
}

const select = (value: number[] | BySpace | undefined, space: keyof BySpace) =>
  Array.isArray(value) ? value : value?.[space]

const allTypes: ThresholdType[] = ['unc', 'FWE', 'FDR']

/**
 * The probabilities that can be used as thresholds; the others are ignored. If
 * there are both a volume and surfaces, only those available for both.
 */
export function getThresholdTypes(contrast: Contrast) {
  const { ReselCounts: counts } = contrast
  const spaces = (['Volume', 'Surface'] as const).filter(
    (space) => Array.isArray(counts) || counts?.[space]
  )
  const fields = spaces.map((space) => getRandomField(contrast, space))
  const hasEach = (key: 'R' | 'V2R') =>
    fields.length > 0 && fields.every((field) => field[key] !== undefined)
  const isConjunction = fields.some(({ n }) => n > 1)
  return {
    height: hasEach('R') ? allTypes : allTypes.filter((type) => type !== 'FWE'),
    // As in SPM, clusters of conjunctions have no false discovery rate
    extent: hasEach('V2R')
      ? allTypes.filter((type) => type !== 'FDR' || !isConjunction)
      : []
  }
}

function isNumberArray(obj: any): obj is number[] {
  return Array.isArray(obj) && obj.every((value) => typeof value === 'number')
}

function isPositiveNumberArray(obj: any): obj is number[] {
  return (
    Array.isArray(obj) &&
    obj.length > 0 &&
    obj.every((value) => typeof value === 'number' && value > 0)
  )
}

function isPositiveInteger(obj: any): obj is number {
  return typeof obj === 'number' && obj > 0 && obj === Math.round(obj)
}
