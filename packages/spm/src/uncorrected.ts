// SPDX-License-Identifier: GPL-2.0-or-later
// Translated to TypeScript, with changes, from the functions of SPM12 with the same names,
// whose authors and copyright are given in each of them

import jstat from "jstat"
import type { DegreesOfFreedom, Distribution } from "./types"

export function spm_z2p(
  Z: number,
  df: DegreesOfFreedom,
  STAT: Distribution | "P",
  n: number = 1,
) {
  // Compute the p-value of a test statistic
  // Copyright (C) 2014 Wellcome Trust Centre for Neuroimaging
  // Guillaume Flandin
  // $Id: spm_z2p.m 5824 2014-01-02 14:50:13Z guillaume $

  if (STAT === "P") return Z

  const p =
    STAT === "Z"
      ? jstat.normal.cdf(Z, 0, 1)
      : STAT === "T"
        ? jstat.studentt.cdf(Z, df[1])
        : STAT === "X"
          ? jstat.chisquare.cdf(Z, df[1])
          : STAT === "F"
            ? jstat.centralF.cdf(Z, df[0], df[1])
            : (() => {
                throw new Error("Unknown STAT")
              })()
  return (1 - p) ** n
}

export function spm_u(
  a: number,
  df: [number, number],
  STAT: Distribution | "P",
): number {
  // uncorrected critical height threshold at a specified significance level
  // Copyright (C) 2008 Wellcome Trust Centre for Neuroimaging
  // Karl Friston
  // $Id: spm_u.m 2690 2009-02-04 21:44:28Z guillaume $

  return STAT === "Z"
    ? jstat.normal.inv(1 - a, 0, 1)
    : STAT === "T"
      ? jstat.studentt.inv(1 - a, df[1])
      : STAT === "X"
        ? jstat.chisquare.inv(1 - a, df[1])
        : STAT === "F"
          ? jstat.centralF.inv(1 - a, df[0], df[1])
          : STAT === "P"
            ? a
            : (() => {
                throw new Error("Unknown STAT")
              })()
}

export function spm_P_Bonf(
  Z: number,
  df: DegreesOfFreedom,
  STAT: Distribution,
  S: number,
  n: number,
) {
  // Copyright (C) 1999-2014 Wellcome Trust Centre for Neuroimaging
  // Thomas Nichols
  // $Id: spm_P_Bonf.m 5824 2014-01-02 14:50:13Z guillaume $

  const P = S * spm_z2p(Z, df, STAT, n)
  return Math.min(P, 1)
}
