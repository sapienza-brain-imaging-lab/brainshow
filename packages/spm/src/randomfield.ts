// SPDX-License-Identifier: GPL-2.0-or-later
// Translated to TypeScript, with changes, from the functions of SPM12 with the same names,
// whose authors and copyright are given in each of them

import { gammaln } from '@toshiara/special-gammaln'
import gamma from 'gamma'
import jstat from 'jstat'
import type { Distribution } from './types'
import { spm_u, spm_z2p } from './uncorrected'

export function spm_P(
  c: number,
  k: number,
  Z: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number,
  S?: number
) {
  // Return the [un]corrected P value using unified EC theory
  // Copyright (C) 2001-2011 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols
  // $Id: spm_P.m 4419 2011-08-03 18:42:35Z guillaume $

  const { P } = spm_P_RF(c, k, Z, df, STAT, R, n)
  const Pbonf =
    S !== undefined && c === 1 && k === 0 && R.length > 0
      ? spm_P_Bonf(Z, df, STAT, S, n)
      : 1
  return Math.min(P, Pbonf)
}

export function spm_P_RF(
  c: number,
  k: number,
  Z: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number
) {
  // Returns the [un]corrected P value using unified EC theory
  // Copyright (C) 1999-2013 Wellcome Trust Centre for Neuroimaging
  // Karl Friston
  // $Id: spm_P_RF.m 5770 2013-11-27 20:12:29Z karl $

  // Get expectations
  // Get EC densities
  let D = lastNonZeroIndex(R) + 1
  R = R.slice(0, D)
  const G = Array.from(
    { length: D },
    (_, i) => Math.sqrt(Math.PI) / gamma((i + 1) / 2)
  )
  const EC = spm_ECdensity(STAT, [Z], df)
    .slice(0, D)
    .map((val) => Math.max(val[0]!, Number.EPSILON))

  // Corrected p value: the first row of the n-th power of the Toeplitz matrix of these values, i.e.
  // the coefficients of the power of a polynomial
  const field = EC.map((e, i) => e * G[i]!)
  let P = field
  for (let i = 1; i < n; i++)
    P = P.map((_, d) =>
      field.slice(0, d + 1).reduce((sum, e, j) => sum + e * P[d - j]!, 0)
    )
  const EM = R.map((r, i) => (r / G[i]!) * P[i]!) // <maxima> over D dimensions
  const Ec = EM.reduce((a, b) => a + b, 0) // <maxima>
  const EN = P[0]! * R[D - 1]! // <resels>
  const Ek = EN / EM[D - 1]! // Ek = EN/EM(D);

  // Get P{n > k}
  D = D - 1
  let p: number

  if (k === 0 || D === 0) {
    p = 1
  } else {
    const beta = (gamma(D / 2 + 1) / Ek) ** (2 / D)
    p = Math.exp(-beta * k ** (2 / D))
  }

  // Poisson clumping heuristic {for multiple clusters}
  return {
    P: 1 - jstat.poisson.cdf(c - 1, (Ec + Number.EPSILON) * p),
    p,
    Ec,
    Ek
  }
}

function lastNonZeroIndex(arr: number[]) {
  // Get the last non-zero index of the array
  return arr.map((v) => v !== 0).lastIndexOf(true)
}

export function spm_P_Bonf(
  Z: number,
  df: [number, number],
  STAT: Distribution,
  S: number,
  n: number
) {
  // Return the corrected P value using Bonferroni
  // Copyright (C) 1999-2014 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols
  // $Id: spm_P_Bonf.m 5824 2014-01-02 14:50:13Z guillaume $

  const P = S * spm_z2p(Z, df, STAT, n)
  return Math.min(P, 1)
}

export function spm_uc(
  a: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number,
  S: number
) {
  const u = spm_uc_RF(a, df, STAT, R, n)
  return S !== undefined && R.length > 0
    ? Math.min(u, spm_uc_Bonf(a, df, STAT, S, n))
    : u
}

export function spm_uc_RF(
  a: number,
  df: [number, number],
  STAT: Distribution,
  R: number[],
  n: number
) {
  // Corrected critical height threshold at a specified significance level
  // Copyright (C) 1999-2012 Wellcome Trust Centre for Neuroimaging
  // Karl Friston
  // $Id: spm_uc_RF.m 4634 2012-02-01 19:01:09Z guillaume $

  // Find approximate value
  let u = spm_u((a / Math.max(...R)) ** (1 / n), df, STAT)
  const du = 1e-6

  // Approximate estimate using E{m}
  let d = 1
  while (Math.abs(d) > 1e-6) {
    const { Ec: p } = spm_P_RF(1, 0, u, df, STAT, R, n)
    const { Ec: q } = spm_P_RF(1, 0, u + du, df, STAT, R, n)
    d = (a - p) / ((q - p) / du)
    u += d
    if (!Number.isFinite(u)) return Infinity
  }

  // Refined estimate using 1 - exp(-E{m})
  d = 1
  while (Math.abs(d) > 1e-6) {
    const { P: p } = spm_P_RF(1, 0, u, df, STAT, R, n)
    const { P: q } = spm_P_RF(1, 0, u + du, df, STAT, R, n)
    d = (a - p) / ((q - p) / du)
    u += d
    if (!Number.isFinite(u)) return Infinity
  }

  return u
}

export function spm_uc_Bonf(
  a: number,
  df: [number, number],
  STAT: Distribution,
  S: number,
  n: number
) {
  // Corrected critical height threshold at a specified significance level
  // Copyright (C) 1999-2015 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols
  // $Id: spm_uc_Bonf.m 6416 2015-04-21 15:34:10Z guillaume $

  return spm_u((a / S) ** (1 / n), df, STAT)
}

export function spm_ECdensity(
  STAT: Distribution,
  t: number[],
  df: [number, number]
) {
  // Returns the Euler characteristic (EC) density
  // Copyright (C) 1999-2013 Wellcome Trust Centre for Neuroimaging
  // Karl Friston
  // $Id: spm_ECdensity.m 5544 2013-06-12 11:01:49Z guillaume $

  // EC densities
  t = Array.from(t).flat() // Ensure t is a 1D array
  const EC: number[][] = Array(4)
    .fill(0)
    .map(() => Array(t.length).fill(0))

  if (STAT === 'Z') {
    // Gaussian Field
    const a = 4 * Math.log(2)
    const b = t.map((value) => Math.exp(-(value ** 2) / 2))

    EC[0] = b.map((_, i) => 1 - jstat.normal.cdf(t[i]!, 0, 1))
    EC[1] = b.map((value) => (a ** (1 / 2) / (2 * Math.PI)) * value)
    EC[2] = b.map((value, i) => (a / (2 * Math.PI) ** (3 / 2)) * value * t[i]!)
    EC[3] = b.map(
      (value, i) =>
        (a ** (3 / 2) / (2 * Math.PI) ** 2) * value * (t[i]! ** 2 - 1)
    )
  } else if (STAT === 'T') {
    // T - Field
    const v = df[1]
    const a = 4 * Math.log(2)
    const b = Math.exp(gammaln((v + 1) / 2) - gammaln(v / 2))
    const c = t.map((value) => (1 + value ** 2 / v) ** ((1 - v) / 2))

    EC[0] = c.map((_, i) => 1 - jstat.studentt.cdf(t[i]!, v))
    EC[1] = c.map((value) => (a ** (1 / 2) / (2 * Math.PI)) * value)
    EC[2] = c.map(
      (value, i) =>
        (((a / (2 * Math.PI) ** (3 / 2)) * value * t[i]!) /
          (v / 2) ** (1 / 2)) *
        b
    )
    EC[3] = c.map(
      (value, i) =>
        (a ** (3 / 2) / (2 * Math.PI) ** 2) *
        value *
        (((v - 1) * t[i]! ** 2) / v - 1)
    )
  } else if (STAT === 'X') {
    // X - Field
    const v = df[1]
    const a = (4 * Math.log(2)) / (2 * Math.PI)
    const b = t.map(
      (value) =>
        (value ** ((1 / 2) * (v - 1)) * Math.exp(-value / 2 - gammaln(v / 2))) /
        2 ** ((v - 2) / 2)
    )

    EC[0] = b.map((_, i) => 1 - jstat.chisquare.cdf(t[i]!, v))
    EC[1] = b.map((value) => a ** (1 / 2) * value)
    EC[2] = b.map((value, i) => a * value * (t[i]! - (v - 1)))
    EC[3] = b.map(
      (value, i) =>
        a ** (3 / 2) *
        value *
        (t[i]! ** 2 - (2 * v - 1) * t[i]! + (v - 1) * (v - 2))
    )
  } else if (STAT === 'F') {
    // F Field
    const k = df[0]
    const v = df[1]
    const a = (4 * Math.log(2)) / (2 * Math.PI)
    const b = gammaln(v / 2) + gammaln(k / 2)

    EC[0] = t.map((_, i) => 1 - jstat.centralF.cdf(t[i]!, df[0], df[1]))
    EC[1] = t.map(
      (value) =>
        a ** (1 / 2) *
        Math.exp(gammaln((v + k - 1) / 2) - b) *
        2 ** (1 / 2) *
        ((k * value) / v) ** ((1 / 2) * (k - 1)) *
        (1 + (k * value) / v) ** ((-1 / 2) * (v + k - 2))
    )
    EC[2] = t.map(
      (value) =>
        a *
        Math.exp(gammaln((v + k - 2) / 2) - b) *
        ((k * value) / v) ** ((1 / 2) * (k - 2)) *
        (1 + (k * value) / v) ** ((-1 / 2) * (v + k - 2)) *
        (((v - 1) * k * value) / v - (k - 1))
    )
    EC[3] = t.map(
      (value) =>
        a ** (3 / 2) *
        Math.exp(gammaln((v + k - 3) / 2) - b) *
        2 ** (-1 / 2) *
        ((k * value) / v) ** ((1 / 2) * (k - 3)) *
        (1 + (k * value) / v) ** ((-1 / 2) * (v + k - 2)) *
        ((v - 1) * (v - 2) * ((k * value) / v) ** 2 -
          (2 * v * k - v - k - 1) * ((k * value) / v) +
          (k - 1) * (k - 2))
    )
  }

  return EC
}
