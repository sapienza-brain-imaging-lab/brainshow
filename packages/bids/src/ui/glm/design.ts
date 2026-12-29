import { getDesignGroups } from '../../client'

export type DesignColumn = {
  /** As in the file */
  name: string
  /** Without what its block tells */
  shortName: string
  /** What it has in common with those next to it */
  block?: string
  values: number[]
  /** The largest absolute value: SPM divides each column by it, to show them */
  max: number
}

/** Those of fMRIPrep that are too long */
const shorten = (name: string) =>
  name
    .replace(/^(?:a_comp_cor_)+0*(\d+)$/, 'aCompCor $1')
    .replace(/^framewise_displacement$/, 'FD')

/** The first word, with the number after it, e.g. "Scan 1", and the rest */
const splitName = (name: string) => {
  const [, first, rest] = name.match(/^(\S+(?: \d+)?) (?:- )?(.+)$/) ?? []
  return { first, rest }
}

/** Models can have any columns: a block is what adjacent names have in common */
const getNameParts = (names: string[]) => {
  const parts = names.map(splitName)
  return parts.map(({ first, rest }, i) =>
    first && [parts[i - 1], parts[i + 1]].some((near) => near?.first === first)
      ? { block: first, shortName: shorten(rest!) }
      : undefined
  )
}

/** Columns are in the order of the file: the blocks are those with fewer pieces */
const getGroupNames = (design: number[][], rows: string[][]) => {
  const found = getDesignGroups(design, rows)
  if (!found) return
  const { groups, conditions } = found
  const countPieces = (names: string[]) =>
    names.filter((name, i) => name !== names[i - 1]).length
  const [blocks, others] =
    countPieces(groups) <= countPieces(conditions)
      ? [groups, conditions]
      : [conditions, groups]
  return blocks.map((block, i) => ({ block, shortName: others[i]! }))
}

/** From a design of a GlmResult and, for groups, its rows */
export function getDesignColumns(
  [names = [], ...cells]: string[][],
  rows?: string[][]
): DesignColumn[] {
  const design = cells.map((row) => row.map(Number))
  const parts = (rows && getGroupNames(design, rows)) ?? getNameParts(names)
  return names.map((name, i) => {
    const values = design.map((row) => row[i]!)
    return {
      name,
      shortName: shorten(name),
      ...parts?.[i],
      values,
      max: values.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
    }
  })
}

const sumProducts = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * b[i]!, 0)

/** Of the angle between two columns, as in the "Design orthogonality" of SPM */
export const getCosine = (a: number[], b: number[]) =>
  sumProducts(a, b) / Math.sqrt(sumProducts(a, a) * sumProducts(b, b)) || 0

export function getCorrelation(a: number[], b: number[]) {
  const center = (values: number[]) => {
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length
    return values.map((value) => value - mean)
  }
  return getCosine(center(a), center(b))
}

export type Run = { start: number; end: number }

/** The first volume of each run, and the one after the last: from *_design.json */
export function getRuns(runs: unknown): Run[] {
  if (!Array.isArray(runs)) return []
  let start = 0
  return runs.map((run) => {
    const end = start + (Number(run?.NumberOfVolumes) || 0)
    const found = { start, end }
    start = end
    return found
  })
}

/** As short as possible, to be next to the others of its column */
export function formatCell(value: number, max: number) {
  const digits = max > 0 ? 2 - Math.floor(Math.log10(max)) : 0
  // Without a negative zero
  return String(Number(value.toFixed(Math.min(20, Math.max(0, digits)))) || 0)
}

export const formatNumber = (value: number) =>
  String(Number(value.toPrecision(3)))
