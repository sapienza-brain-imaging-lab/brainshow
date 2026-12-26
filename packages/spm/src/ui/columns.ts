import type { ClusterRow, PeakRow, StatsTable } from '#/table'

export type TableName = 'clusters' | 'peaks'

type AnyRow = Partial<ClusterRow & PeakRow> &
  Pick<PeakRow, 'point' | 'stat' | 'Z'>

export type Column = {
  label: string
  /** In the file: like those of the tables of the Matlab toolbox */
  name: string
  hint?: string
  width: number
  isText?: boolean
  get: (row: AnyRow) => number | string | undefined
  /** By default, as it is */
  format?: (value: number) => string
}

const decimals = (digits: number) => (value: number) => value.toFixed(digits)

const formatP = (p: number) =>
  p > 0 && p < 1e-4 ? p.toExponential(1) : p.toFixed(4)

const cluster: Column = {
  label: 'Cluster',
  name: 'Cluster',
  width: 64,
  get: (row) => row.cluster
}
const structure: Column = {
  label: 'Structure',
  name: 'Structure',
  hint: 'Where the peak is',
  width: 230,
  isText: true,
  get: (row) => row.name
}
const place = ['x', 'y', 'z'].map(
  (label, i): Column => ({
    label,
    name: `Location_${i + 1}`,
    hint: 'Coordinates of the peak, in mm',
    width: 48,
    get: (row: AnyRow) => row.point[i],
    // Not "-0"
    format: (value: number) => `${Math.round(value) || 0}`
  })
)
const getStatistics = (statistic: string): Column[] => [
  {
    label: statistic,
    name: statistic,
    hint: 'Value of the peak',
    width: 64,
    get: (row) => row.stat,
    format: decimals(2)
  },
  {
    label: 'Z',
    name: 'Z',
    hint: 'Equivalent Z value of the peak',
    width: 56,
    get: (row) => row.Z,
    format: decimals(2)
  }
]
const getP = (
  label: string,
  name: string,
  key: 'pUnc' | 'pFwe' | 'pFdr' | 'pTopoFdr',
  hint: string
): Column => ({
  label,
  name,
  hint,
  width: 76,
  get: (row) => row[key],
  format: formatP
})
const uncorrected = getP('p unc', 'UncorrectedP', 'pUnc', 'Uncorrected')
const fwe = getP('p FWE', 'FweP', 'pFwe', 'Family-wise error')

/** The columns of a table, for the statistic of a contrast: T or F */
export function getColumns(table: TableName, statistic: string): Column[] {
  if (table === 'clusters')
    return [
      structure,
      {
        label: 'Size',
        name: 'Size',
        hint: 'Voxels or vertices',
        width: 60,
        get: (row) => row.size
      },
      {
        label: 'Peaks',
        name: 'NumPeaks',
        width: 56,
        get: (row) => row.numPeaks
      },
      {
        label: 'Main peak',
        name: 'MainPeak',
        hint: 'Its row in the table of the peaks',
        width: 76,
        get: (row) => row.mainPeak
      },
      ...place,
      ...getStatistics(statistic),
      uncorrected,
      fwe,
      getP('p FDR', 'TopoFdrP', 'pTopoFdr', 'False discovery rate of clusters')
    ]
  const measures: Column[] = [
    {
      label: 'Basin size',
      name: 'BasinSize',
      hint: 'Voxels or vertices',
      width: 76,
      get: (row) => row.size
    },
    {
      label: 'Basin depth',
      name: 'BasinDepth',
      hint: 'From the peak to the highest point on the way to another basin',
      width: 84,
      get: (row) => row.depth,
      format: decimals(2)
    },
    {
      label: 'Basin volume',
      name: 'BasinVolume',
      hint: 'Sum of what is above that point',
      width: 92,
      get: (row) => row.volume,
      format: decimals(2)
    }
  ]
  return [
    structure,
    cluster,
    ...measures,
    ...place,
    ...getStatistics(statistic),
    uncorrected,
    fwe,
    getP('p FDR', 'FdrP', 'pFdr', 'False discovery rate of voxels or vertices'),
    getP('p topo', 'TopoFdrP', 'pTopoFdr', 'False discovery rate of peaks')
  ]
}

/** What is shown in a cell */
export function formatCell({ get, format }: Column, row: AnyRow) {
  const value = get(row)
  if (value === undefined) return '–'
  if (typeof value === 'string') return value
  if (value === Number.POSITIVE_INFINITY) return '∞'
  return format ? format(value) : `${value}`
}

/** As text separated by tabs; what is missing is "n/a", as in BIDS */
export function toTsv(table: StatsTable, name: TableName, statistic: string) {
  const columns = getColumns(name, statistic)
  const rows = table[name].map((row: AnyRow) =>
    columns.map(({ get }) => get(row) ?? 'n/a')
  )
  return [columns.map(({ name }) => name), ...rows]
    .map((cells) => `${cells.join('\t')}\n`)
    .join('')
}
