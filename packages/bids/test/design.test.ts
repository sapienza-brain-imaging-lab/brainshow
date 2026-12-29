import { expect, test } from 'vitest'
import {
  formatCell,
  getCorrelation,
  getCosine,
  getDesignColumns,
  getRuns
} from '../src/ui/glm/design'
import {
  getCellSize,
  initialView,
  limitView,
  numberHeight,
  zoomView
} from '../src/ui/glm/zoom'

const getNames = (columns: ReturnType<typeof getDesignColumns>) =>
  columns.map(({ block, shortName }) => [block, shortName])

test('columns are grouped by what their names have in common', () => {
  const getParts = (...names: string[]) => getNames(getDesignColumns([names]))
  expect(
    getParts(
      'faces',
      'Scan 1 framewise_displacement',
      'Scan 1 a_comp_cor_a_comp_cor_00',
      'Scan 2 constant'
    )
  ).toEqual([
    [undefined, 'faces'],
    ['Scan 1', 'FD'],
    ['Scan 1', 'aCompCor 0'],
    // Alone
    [undefined, 'Scan 2 constant']
  ])
  // Conditions can be separate for each run
  expect(
    getParts('Scan 1 a', 'Scan 1 b', 'Scan 2 a', 'Scan 2 b', 'Scan 1 c', 'Scan 1 d')
  ).toEqual([
    ['Scan 1', 'a'],
    ['Scan 1', 'b'],
    ['Scan 2', 'a'],
    ['Scan 2', 'b'],
    ['Scan 1', 'c'],
    ['Scan 1', 'd']
  ])
  expect(getParts('x - a', 'x - b', 'left hand', 'right hand')).toEqual([
    ['x', 'a'],
    ['x', 'b'],
    [undefined, 'left hand'],
    [undefined, 'right hand']
  ])
})

test('columns have the values of the file', () => {
  const [column] = getDesignColumns([['a'], ['-4'], ['2']])
  expect(column).toEqual({ name: 'a', shortName: 'a', values: [-4, 2], max: 4 })
})

test('columns of groups have a group and a condition', () => {
  const names = ['x - a', 'y - a', 'x - b', 'y - b']
  const design = names.map((_, i) => names.map((_, j) => (i === j ? '1' : '0')))
  const rows = [
    ['subject', 'group', 'condition'],
    ['1', 'x', 'a'],
    ['2', 'y', 'a'],
    ['1', 'x', 'b'],
    ['2', 'y', 'b']
  ]
  expect(getNames(getDesignColumns([names, ...design], rows))).toEqual([
    ['a', 'x'],
    ['a', 'y'],
    ['b', 'x'],
    ['b', 'y']
  ])
  // Only one group
  const single = getDesignColumns([['a'], ['1']], [rows[0]!, rows[1]!])
  expect(getNames(single)).toEqual([[undefined, 'a']])
})

test('columns are compared as in SPM', () => {
  expect(getCosine([1, 0], [0, 1])).toBe(0)
  expect(getCosine([1, 2], [-2, -4])).toBeCloseTo(-1)
  expect(getCosine([0, 0], [1, 1])).toBe(0)
  // Not orthogonal, even if they are never active together
  expect(getCorrelation([1, 0], [0, 1])).toBeCloseTo(-1)
})

test('numbers in the cells are short', () => {
  expect(formatCell(-0.000798, 0.17)).toBe('-0.001')
  expect(formatCell(-0.0000664, 1.14)).toBe('0')
  expect(formatCell(1, 1)).toBe('1')
  expect(formatCell(0, 0)).toBe('0')
})

test('runs are one after the other', () => {
  const runs = [{ NumberOfVolumes: 5 }, { NumberOfVolumes: 7 }]
  expect(getRuns(runs)).toEqual([
    { start: 0, end: 5 },
    { start: 5, end: 12 }
  ])
  expect(getRuns(undefined)).toEqual([])
})

const size = {
  numRows: 1000,
  numColumns: 20,
  width: 600,
  height: 400,
  numberWidth: 58
}

test('the point under the mouse does not move', () => {
  const point = { x: 310, y: 170 }
  const getCell = (view: typeof initialView) => {
    const { rowHeight, columnWidth } = getCellSize(size, view.scale)
    return [
      view.top + point.y / rowHeight,
      (view.left + point.x) / columnWidth
    ] as const
  }
  let view = initialView
  const [row, column] = getCell(view)
  for (let i = 0; i < 8; i++) view = zoomView(size, view, 1.6, point)
  expect(getCell(view)[0]).toBeCloseTo(row)
  expect(getCell(view)[1]).toBeCloseTo(column)
  // Now there is room for the numbers
  const { rowHeight, columnWidth } = getCellSize(size, view.scale)
  expect(rowHeight).toBeGreaterThan(numberHeight)
  expect(columnWidth).toBe(58)
  expect(zoomView(size, view, 1e-3, point)).toEqual(initialView)
})

test('nothing outside the matrix is shown', () => {
  expect(limitView(size, { scale: 2, top: 900, left: 50 })).toEqual({
    scale: 2,
    top: 500,
    left: 0
  })
  expect(limitView(size, { scale: 0.5, top: -3, left: -1 })).toEqual(initialView)
})
