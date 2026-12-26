// SPDX-License-Identifier: GPL-2.0-or-later
// Translated to TypeScript, with changes, from the functions of SPM12 with the same names,
// whose authors and copyright are given in each of them

import { spm_P_RF } from "./randomfield"
import type { DegreesOfFreedom, Distribution } from "./types"
import { spm_z2p } from "./uncorrected"

export function spm_P_FDR(
  Z: number[],
  df: [number, number],
  STAT: Distribution | "P",
  n: number,
  Ps: number[],
): number[] {
  // Returns the corrected FDR P value
  // Copyright (C) 2008-2014 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols and Ged Ridgway
  // $Id: spm_P_FDR.m 5824 2014-01-02 14:50:13Z guillaume $

  // Set Benjamini & Yeuketeli cV for independence/PosRegDep case
  const cV = 1

  // Calculate p-value of Z
  const PZ = Z.map((Z) => spm_z2p(Z, df, STAT, n))

  // Calculate FDR p-values
  // If Z is a value in the statistic image, then the adjusted p-value
  // defined in Yekutieli & Benjamini (1999) (eqn 3) is obtained. If Z
  // isn't a value in the image, then the adjusted p-value for the next
  // smallest statistic value (next largest uncorrected p) is returned.

  // "Corrected" p-values
  const S = Ps.length
  const Qs = Ps.map((p, index) => ((p * S) / (index + 1)) * cV)

  // "Adjusted" p-values
  const P = new Array(PZ.length).fill(0)

  for (let i = 0; i < PZ.length; i++) {
    // Find PZ[i] in Ps, or smallest Ps[j] s.t. Ps[j] >= PZ[i]
    const I = Ps.findIndex((p) => p >= PZ[i]!)

    // "Adjusted" p-values
    if (I === -1) P[i] = 1
    else {
      P[i] = Qs[I]
      for (let j = I; j < Qs.length; j++) {
        if (Qs[j]! < P[i]) P[i] = Qs[j]
      }
    }
  }

  return P
}

export function spm_P_peakFDR(
  Z: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number,
  ui: number,
  Ps: number[],
) {
  // Return the corrected peak FDR q-value
  // Copyright (C) 2009-2012 Wellcome Trust Centre for Neuroimaging
  // Justin Chumbley & Guillaume Flandin
  // $Id: spm_P_peakFDR.m 5160 2012-12-21 16:58:38Z guillaume $

  // Expected Euler characteristic for level ui
  const { Ec: Eu } = spm_P_RF(1, 0, ui, df, STAT, R, n)

  // Expected Euler characteristic for level Z
  const { Ec: Ez } = spm_P_RF(1, 0, Z, df, STAT, R, n)

  // Uncorrected p-value for peaks using Random Field Theory
  Z = Ez / Eu

  // q value using the  Benjamini & Hochberch False Discovery Rate procedure
  return spm_P_FDR([Z], df, "P", n, Ps)[0]!
}

export function spm_P_clusterFDR(
  k: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number,
  ui: number,
  Ps: number[],
) {
  // Return the corrected FDR q-value
  // Copyright (C) 2009 Wellcome Trust Centre for Neuroimaging
  // Justin Chumbley & Guillaume Flandin
  // $Id: spm_P_clusterFDR.m 2764 2009-02-19 15:30:03Z guillaume $

  const { p: Z } = spm_P_RF(1, k, ui, df, STAT, R, n)
  return spm_P_FDR([Z], df, "P", n, Ps)[0]!
}

export function spm_uc_FDR(q: number, Z: number[], Ps: number[]): number {
  // False Discovery critical height threshold
  // Copyright (C) 2002-2015 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols
  // $Id: spm_uc_FDR.m 6643 2015-12-11 16:57:25Z guillaume $

  const cV = 1

  // Calculate p values of image (if needed)
  // --------------------------------------------------------------------------
  const S = Ps.length

  // Calculate FDR inequality RHS
  // --------------------------------------------------------------------------
  const Fi = Array.from({ length: S }, (_, i) => (((i + 1) / S) * q) / cV)

  // Find threshold
  // --------------------------------------------------------------------------
  const I = Ps.map((p, index) => p <= Fi[index]!).lastIndexOf(true)
  return I === -1 ? Infinity : Z[I]!
}

export function spm_uc_peakFDR(
  Z: number[],
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number,
  ui: number,
) {
  // Peak False Discovery critical height threshold
  // Copyright (C) 2009-2013 Wellcome Trust Centre for Neuroimaging
  // Justin Chumbley & Guillaume Flandin
  // $Id: spm_uc_peakFDR.m 5224 2013-02-01 12:19:17Z guillaume $

  // Code heavily modified and simplified for our use case

  // Expected Euler characteristic for level ui
  const { Ec: Eu } = spm_P_RF(1, 0, ui, df, STAT, R, n)

  // Uncorrected p-value for peaks using Random Field Theory
  const Ez = Z.map((Z) => {
    const { Ec } = spm_P_RF(1, 0, Z, df, STAT, R, n)
    return Ec
  })

  // Calculate uncorrected p-values and sort
  return Ez.map((ez) => ez / Eu).sort((a, b) => a - b)
}

export function spm_uc_clusterFDR(
  clusterSizes: number[],
  df: DegreesOfFreedom,
  STAT: Distribution,
  R: number[],
  n: number,
  ui: number,
  V2R: number,
) {
  // Cluster False Discovery critical extent threshold
  // Copyright (C) 2009-2013 Wellcome Trust Centre for Neuroimaging
  // Justin Chumbley & Guillaume Flandin
  // $Id: spm_uc_clusterFDR.m 5809 2013-12-20 14:30:22Z guillaume $

  // Code heavily modified and simplified for our use case

  const Ps = clusterSizes.map((value) => {
    const { p } = spm_P_RF(1, value * V2R, ui, df, STAT, R, n)
    return p
  })

  return Ps.sort().sort((a, b) => a - b)
}
