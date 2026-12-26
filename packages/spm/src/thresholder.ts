import type {
  BrainImage,
  BrainMap,
  BrainMapData,
  MapThresholder,
  Threshold,
  Thresholder
} from '@brainshow/data'
import {
  spm_P_clusterFDR,
  spm_P_FDR,
  spm_P_peakFDR,
  spm_uc_clusterFDR,
  spm_uc_FDR,
  spm_uc_peakFDR
} from './fdr'
import { spm_P, spm_P_RF, spm_uc } from './randomfield'
import {
  type ClusterStat,
  type Contrast,
  getRandomField,
  type PeakStat,
  type SpmThreshold,
  type ThresholdType
} from './types'
import { spm_u, spm_z2p } from './uncorrected'

export type Spm = {
  stats(): Promise<
    | {
        peakStats: PeakStat[]
        clusterStats: ClusterStat[]
      }
    | undefined
  >
}

/** The thresholds of an image with a contrast */
export class SpmThresholder implements Thresholder {
  /** Clones share this thresholder, but each has its own thresholds */
  private readonly surfaces = new WeakMap<BrainImage, Family>()

  constructor(private readonly contrast: Contrast) {}

  heightThresholdChanged(
    oldThreshold: SpmThreshold,
    newThreshold: SpmThreshold
  ) {
    return (
      (oldThreshold.heightThreshold ?? -Infinity) !==
        (newThreshold.heightThreshold ?? -Infinity) ||
      (oldThreshold.heightThresholdP ?? 1) !==
        (newThreshold.heightThresholdP ?? 1) ||
      (oldThreshold.heightThresholdType ?? 'unc') !==
        (newThreshold.heightThresholdType ?? 'unc')
    )
  }

  extentThresholdChanged(
    oldThreshold: SpmThreshold,
    newThreshold: SpmThreshold
  ) {
    return (
      (oldThreshold.extentThreshold ?? 0) !==
        (newThreshold.extentThreshold ?? 0) ||
      (oldThreshold.extentThresholdP ?? 1) !==
        (newThreshold.extentThresholdP ?? 1) ||
      (oldThreshold.extentThresholdType ?? 'FDR') !==
        (newThreshold.extentThresholdType ?? 'FDR')
    )
  }

  mapThresholder(map: BrainMap) {
    const family =
      (map.type === 'surface' && this.surfaces.get(map.image)) || new Family()
    if (map.type === 'surface') this.surfaces.set(map.image, family)
    family.maps.push(map)
    return new SpmMapThresholder(map, this.contrast, family)
  }
}

/**
 * The maps that are corrected together, because they are a single family of
 * tests: a volume or, if they have been loaded, both hemispheres
 */
class Family {
  readonly maps: BrainMap[] = []
  /** The frame and the number of maps of the values below */
  private preparedFrame?: number
  private preparedMaps = 0
  /** All the values, before applying any threshold */
  Zs: number[] = []
  Ps?: number[]
  Pp?: number[]
  Pc?: number[]

  /** Before applying the height threshold to any of the maps */
  prepare(frame: number) {
    this.Pp = undefined
    this.Pc = undefined
    if (this.preparedFrame === frame && this.preparedMaps === this.maps.length)
      return
    this.preparedFrame = frame
    this.preparedMaps = this.maps.length
    this.Ps = undefined
    this.Zs = []
    for (const { data } of this.maps)
      for (const Z of data.values) if (Number.isFinite(Z)) this.Zs.push(Z)
  }

  /** Number of tests */
  get S() {
    return this.Zs.length
  }

  /** Sizes of all the clusters above the height threshold */
  get clusterSizes() {
    return this.maps.flatMap((map) => map.unfilteredClusterization?.size ?? [])
  }

  /** Values of all the peaks above the height threshold */
  get peaks() {
    return this.maps.flatMap((map) => map.unfilteredLocalMaxima?.values ?? [])
  }
}

class SpmMapThresholder implements MapThresholder {
  /** Number of contrasts */
  private readonly n: number
  /** RESEL counts, if they are known */
  private readonly R?: number[]
  /** Resels in a voxel, if both these and the smoothness are known */
  private readonly V2R?: number

  constructor(
    readonly map: BrainMap,
    private readonly contrast: Contrast,
    private readonly family: Family
  ) {
    const { n, R, V2R } = getRandomField(
      contrast,
      map.type === 'volume' ? 'Volume' : 'Surface'
    )
    this.n = n
    this.R = R
    this.V2R = V2R
  }

  extendMap(map: BrainMap) {
    const spm = map as BrainMap & Spm
    spm.stats = () => this.stats()
  }

  computeHeightThreshold(_data: BrainMapData, threshold: Threshold) {
    const {
      heightThreshold = -Infinity,
      heightThresholdP = 1,
      heightThresholdType = 'unc'
    } = threshold as SpmThreshold

    this.family.prepare(this.map.frame)
    if (heightThresholdP >= 1) return heightThreshold
    // It cannot be computed: see getThresholdTypes()
    if (heightThresholdType === 'FWE' && !this.R) return heightThreshold
    if (heightThresholdType === 'FDR') this.prepareFdr()

    return Math.max(
      heightThreshold,
      heightThresholdType === 'unc'
        ? spm_u(
            heightThresholdP ** (1 / this.n),
            this.contrast.DegreesOfFreedom,
            this.contrast.Distribution
          )
        : heightThresholdType === 'FWE'
          ? spm_uc(
              heightThresholdP,
              this.contrast.DegreesOfFreedom,
              this.contrast.Distribution,
              this.R!,
              this.n,
              this.family.S
            )
          : spm_uc_FDR(heightThresholdP, this.family.Zs, this.family.Ps!)
    )
  }

  computeExtentThreshold(_data: BrainMapData, threshold: Threshold) {
    const {
      extentThreshold = 0,
      extentThresholdP = 1,
      extentThresholdType = 'FDR'
    } = threshold as SpmThreshold

    if (extentThresholdP >= 1 || this.V2R === undefined) return extentThreshold
    if (extentThresholdType === 'FDR' && this.n > 1) return extentThreshold
    const { size } = this.map.unfilteredClusterization!
    const clusterPValues = this.getClusterPvalues(
      size,
      this.map.heightThreshold,
      extentThresholdType
    )
    let smallest = Infinity
    clusterPValues.forEach((pval, index) => {
      if (pval < extentThresholdP && size[index]! < smallest)
        smallest = size[index]!
    })
    return Math.max(extentThreshold, smallest)
  }

  /** Only if both the RESEL counts and the smoothness are known */
  private getClusterPvalues(
    sizes: number[],
    heightThreshold: number,
    type: ThresholdType
  ) {
    const R = this.R!
    const V2R = this.V2R!
    if (type === 'unc') {
      return sizes.map((k) => {
        const { p } = spm_P_RF(
          1,
          k * V2R,
          heightThreshold,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          R,
          this.n
        )
        return p
      })
    } else if (type === 'FWE') {
      return sizes.map((k) =>
        spm_P(
          1,
          k * V2R,
          heightThreshold,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          R,
          this.n,
          this.family.S
        )
      )
    } else {
      // FDR
      this.prepareClusterFdr(R, V2R)
      return sizes.map((k) =>
        spm_P_clusterFDR(
          k * V2R,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          R,
          this.n,
          heightThreshold,
          this.family.Pc!
        )
      )
    }
  }

  async stats() {
    const { clusterization, localMaxima } = this.map
    // While the values are being loaded again
    if (!clusterization || !localMaxima) return
    const { labels, count, size } = clusterization
    const { indices, values } = localMaxima
    this.prepareFdr()
    if (this.R) this.preparePeakFdr(this.R)
    // False discovery rates regard all the clusters above the height threshold
    if (this.R && this.V2R !== undefined && this.n === 1)
      this.prepareClusterFdr(this.R, this.V2R)

    const peakClusters = indices.map((index) => labels[index])
    const maximaSortIndices = Array.from(values.keys()).sort(
      (a, b) => values[b]! - values[a]!
    )
    const clusterPeaks = maximaSortIndices.reduce(
      (map, index) => {
        map[peakClusters[index]! - 1]!.push(index)
        return map
      },
      Array.from({ length: count }, (): number[] => [])
    )
    const clusterMaxPeak = clusterPeaks.map((p) => values[p[0]!]!)
    const clusterSortIndices = Array.from(clusterMaxPeak.keys()).sort(
      (a, b) => clusterMaxPeak[b]! - clusterMaxPeak[a]!
    )

    const clusterStats = clusterSortIndices.map((index) =>
      this.clusterStats(index + 1, size[index]!)
    )
    const peakStats = clusterSortIndices.flatMap((cluster) =>
      clusterPeaks[cluster]!.map((index) =>
        this.peakStats(indices[index]!, cluster + 1, values[index]!)
      )
    )
    return { peakStats, clusterStats }
  }

  private peakStats(index: number, cluster: number, stat: number): PeakStat {
    const { R } = this
    // As in the tables of SPM: 1 - exp(-p), which is p when it is small
    const pUnc = spm_P(
      1,
      0,
      stat,
      this.contrast.DegreesOfFreedom,
      this.contrast.Distribution,
      [1],
      this.n
    )
    const Z =
      pUnc < Number.EPSILON * 10
        ? Infinity
        : spm_u(pUnc, this.contrast.DegreesOfFreedom, 'Z')
    return {
      index,
      cluster,
      stat,
      Z,
      pUnc,
      pFwe:
        R &&
        spm_P(
          1,
          0,
          stat,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          R,
          this.n,
          this.family.S
        ),
      pFdr: spm_P_FDR(
        [stat],
        this.contrast.DegreesOfFreedom,
        this.contrast.Distribution,
        this.n,
        this.family.Ps!
      )[0]!,
      pTopoFdr:
        R &&
        spm_P_peakFDR(
          stat,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          R,
          this.n,
          this.map.heightThreshold,
          this.family.Pp!
        )
    }
  }

  private clusterStats(index: number, size: number): ClusterStat {
    const { R, V2R } = this
    if (!R || V2R === undefined) return { index, size }
    const k = size * V2R
    const { p: pUnc } = spm_P_RF(
      1,
      k,
      this.map.heightThreshold,
      this.contrast.DegreesOfFreedom,
      this.contrast.Distribution,
      R,
      this.n
    )
    const pFwe = spm_P(
      1,
      k,
      this.map.heightThreshold,
      this.contrast.DegreesOfFreedom,
      this.contrast.Distribution,
      R,
      this.n,
      this.family.S
    )
    // Not for conjunctions, as in SPM: see getThresholdTypes()
    const pTopoFdr =
      this.n === 1
        ? spm_P_clusterFDR(
            k,
            this.contrast.DegreesOfFreedom,
            this.contrast.Distribution,
            R,
            this.n,
            this.map.heightThreshold,
            this.family.Pc!
          )
        : undefined
    return {
      index,
      size,
      pUnc,
      pFwe,
      pTopoFdr
    }
  }

  private prepareFdr() {
    const { family } = this
    if (!family.Ps) {
      family.Zs.sort((a, b) => b - a)
      family.Ps = family.Zs.map((z) =>
        spm_z2p(
          z,
          this.contrast.DegreesOfFreedom,
          this.contrast.Distribution,
          this.n
        )
      )
    }
  }

  private preparePeakFdr(R: number[]) {
    if (!this.family.Pp) {
      this.family.Pp = spm_uc_peakFDR(
        this.family.peaks,
        this.contrast.DegreesOfFreedom,
        this.contrast.Distribution,
        R,
        this.n,
        this.map.heightThreshold
      )
    }
  }

  private prepareClusterFdr(R: number[], V2R: number) {
    if (!this.family.Pc) {
      this.family.Pc = spm_uc_clusterFDR(
        this.family.clusterSizes,
        this.contrast.DegreesOfFreedom,
        this.contrast.Distribution,
        R,
        this.n,
        this.map.heightThreshold,
        V2R
      )
    }
  }
}
