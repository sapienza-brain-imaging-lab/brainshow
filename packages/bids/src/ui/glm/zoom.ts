/** What is shown of a matrix, whose rows are enlarged */
export type MatrixView = {
  /** 1 if all the rows are shown */
  scale: number
  /** The first row, also in part */
  top: number
  /** In pixels, from the first column */
  left: number
}

export type MatrixSize = {
  numRows: number
  numColumns: number
  width: number
  height: number
  /** That of a column in which numbers can be read */
  numberWidth: number
}

/** In rows with this height, numbers can be read */
export const numberHeight = 13
const maxRowHeight = 24
const minColumnWidth = 14

export const initialView: MatrixView = { scale: 1, top: 0, left: 0 }

/** Columns become larger only when there is room for the numbers */
export function getCellSize(size: MatrixSize, scale: number) {
  const rowHeight = (size.height / size.numRows) * scale
  const fit = Math.max(minColumnWidth, size.width / size.numColumns)
  const growth = Math.min(1, Math.max(0, (rowHeight - 8) / (numberHeight - 8)))
  return {
    rowHeight,
    columnWidth: fit + growth * Math.max(0, size.numberWidth - fit)
  }
}

export const canZoom = ({ height, numRows }: MatrixSize) =>
  height / numRows < maxRowHeight

const clamp = (value: number, max: number) =>
  Math.min(Math.max(0, max), Math.max(0, value))

/** The same view, without what is outside the matrix */
export function limitView(size: MatrixSize, view: MatrixView): MatrixView {
  const largest = Math.max(1, (maxRowHeight * size.numRows) / size.height)
  const scale = Math.min(largest, Math.max(1, view.scale))
  const { columnWidth } = getCellSize(size, scale)
  return {
    scale,
    top: clamp(view.top, size.numRows - size.numRows / scale),
    left: clamp(view.left, columnWidth * size.numColumns - size.width)
  }
}

/** Enlarges by a factor: the cell at a point, in pixels, remains there */
export function zoomView(
  size: MatrixSize,
  view: MatrixView,
  factor: number,
  { x, y }: { x: number; y: number }
) {
  const before = getCellSize(size, view.scale)
  const { scale } = limitView(size, { ...view, scale: view.scale * factor })
  const after = getCellSize(size, scale)
  return limitView(size, {
    scale,
    top: view.top + y / before.rowHeight - y / after.rowHeight,
    left: ((view.left + x) / before.columnWidth) * after.columnWidth - x
  })
}
