import { allLabels, type LabelOptions } from "./render"
import type { ImageFileContents } from "./types"

/** The colors of some labels: components are up to 255 */
export type ColorMap = {
  R: number[]
  G: number[]
  B: number[]
  A: number[]
  /** The value of each label; if missing, they start from zero */
  I: number[]
  min?: number
  max?: number
  labels?: string[]
}

/** The colors of all the values between two limits: four components for each */
export type LUT = {
  lut: Uint8ClampedArray
  min?: number
  max?: number
  labels?: string[]
}
export type Color = {
  r: number
  g: number
  b: number
  a: number
}

export type Label = {
  readonly index: number
  readonly name: string
  readonly color: Color
  readonly visible: boolean
}

export interface LabelColorMap {
  readonly numLabels: number
  /** All labels except for the transparent ones, such as the background */
  readonly labels: Label[]
  getLabel(index: number): string
  /** Changes the color of a label for good, whether it is shown or not */
  setLabelColor(index: number, color: Color): void
}

/** The table that is shown, made from the colors of the labels */
export interface LabelTable {
  readonly colormap: LabelColorMap
  /** Shows the labels according to the options: their colors do not change */
  apply(options: LabelOptions): void
}

const getShown = (visible: LabelOptions["visibleLabels"]) =>
  visible === "all" ? undefined : new Set(visible)

/** Writes in a table the colors of the labels, as they are to be shown */
export function renderLabels(
  colors: Uint8ClampedArray,
  { visibleLabels, brightness, highlight }: LabelOptions,
  output: Uint8ClampedArray,
) {
  const shown = getShown(visibleLabels)
  for (let i = 0; i < colors.length; i += 4) {
    const isShown = !shown || shown.has(i / 4)
    // Also black, as the transparency of backgrounds can be ignored
    for (let c = 0; c < 3; c++)
      output[i + c] = isShown ? colors[i + c]! * brightness : 0
    output[i + 3] = isShown ? colors[i + 3]! : 0
  }
  // Transparent items, such as the background, are not labels
  if (!highlight || !colors[highlight.label * 4 + 3]) return
  const { r, g, b, a } = highlight.color
  output.set([r, g, b, a], highlight.label * 4)
}

function isColorMap(cmap: ColorMap | LUT): cmap is ColorMap {
  return (cmap as ColorMap).R !== undefined
}

export function labelColorMap(
  fileContents: ImageFileContents,
  callback: (colormap: LabelColorMap) => void,
): LabelTable {
  if (fileContents.colormapLabel && isEmpty(fileContents.colormapLabel))
    fileContents.colormapLabel = undefined
  const originalMap = fileContents.colormapLabel
  if (!originalMap)
    return {
      colormap: {
        numLabels: 0,
        labels: [],
        getLabel: () => "",
        setLabelColor: () => {},
      },
      apply: () => {},
    }

  const cmap = isColorMap(originalMap)
    ? cmapToLUT(originalMap)
    : {
        ...originalMap,
        lut: originalMap.lut.slice(),
        labels: originalMap.labels?.slice(),
      }
  fileContents.colormapLabel = cmap
  cmap.min ??= 0
  cmap.max ??= cmap.lut.length / 4 - 1
  if (cmap.min > 0) {
    const addItems = cmap.min * 4
    const originalLut = cmap.lut
    cmap.lut = new Uint8ClampedArray(
      Array.from({ length: cmap.lut.length + addItems }, (_, index) =>
        index < addItems ? 0 : originalLut[index - addItems]!,
      ),
    )
    if (cmap.labels)
      cmap.labels.unshift(...Array.from<string>({ length: cmap.min }).fill(""))
    cmap.min = 0
  }
  cmap.labels = cmap.labels?.map((label) =>
    label.startsWith("?") ? "?" : label,
  )

  const numLabels = cmap.max - cmap.min + 1
  const colors = cmap.lut.slice()
  let options = allLabels

  function getLabel(index: number) {
    return cmap.labels?.[index] ?? ""
  }

  // Evaluated at each change, so that components can render it again
  const createInterface = (): LabelColorMap => ({
    numLabels,
    labels: getLabels(),
    getLabel,
    setLabelColor,
  })

  function getLabels() {
    const shown = getShown(options.visibleLabels)
    const labels: Label[] = []
    for (let index = 0; index < colors.length / 4; index++) {
      const [r, g, b, a] = colors.slice(index * 4, index * 4 + 4)
      if (a! > 0)
        labels.push({
          index,
          name: getLabel(index) || `Label ${index}`,
          color: { r: r!, g: g!, b: b!, a: a! },
          visible: !shown || shown.has(index),
        })
    }
    return labels
  }

  function setLabelColor(index: number, { r, g, b }: Color) {
    // The transparency stays: labels without it are not labels
    colors.set([r, g, b], index * 4)
    renderLabels(colors, options, cmap.lut)
    callback(createInterface())
  }

  return {
    get colormap() {
      return createInterface()
    },
    apply(newOptions) {
      options = newOptions
      renderLabels(colors, options, cmap.lut)
    },
  }
}

/** Whether the values of a file are labels */
export const hasLabels = ({ colormapLabel }: ImageFileContents) =>
  !!colormapLabel && !isEmpty(colormapLabel)

/**
 * Scalar files can have a table that only contains the transparent background:
 * their values are not labels
 */
function isEmpty(cmap: ColorMap | LUT) {
  const alpha = isColorMap(cmap) ? cmap.A?.[0] : cmap.lut[3]
  const size = isColorMap(cmap) ? cmap.R.length : cmap.lut.length / 4
  return size === 0 || (size === 1 && alpha === 0)
}

function cmapToLUT({ R, G, B, A, I, labels }: ColorMap): LUT {
  const indexes = I ?? R.map((_, i) => i)
  const min = indexes.reduce((a, b) => Math.min(a, b))
  const max = indexes.reduce((a, b) => Math.max(a, b))
  const lut = new Uint8ClampedArray((max - min + 1) * 4)
  const names = new Array<string>(max - min + 1).fill("")
  indexes.forEach((index, i) => {
    // Without a transparency, only the background is transparent
    const alpha = A?.[i] ?? (index === 0 ? 0 : 255)
    lut.set([R[i]!, G[i]!, B[i]!, alpha], (index - min) * 4)
    names[index - min] = labels?.[i] ?? ""
  })
  return { lut, min, max, labels: names }
}

/** The labels that can be seen, whatever the format of the table */
function getRecords(table?: ColorMap | LUT | null) {
  if (!table || isEmpty(table)) return []
  const { lut, min = 0, labels } = isColorMap(table) ? cmapToLUT(table) : table
  return Array.from({ length: lut.length / 4 }, (_, i) => ({
    index: min + i,
    color: [...lut.subarray(i * 4, i * 4 + 4)],
    name: labels?.[i] ?? "",
  })).filter(({ color }) => color[3]! > 0)
}

/**
 * The labels of two hemispheres in a single table. The same value can be a
 * different label in each of them: in this case, `offset` must be added to all
 * the values of the second one, except for the background.
 */
export function joinLabels(
  left?: ColorMap | LUT | null,
  right?: ColorMap | LUT | null,
) {
  const first = getRecords(left)
  const second = getRecords(right)
  if (first.length + second.length === 0) return { offset: 0 }
  const known = new Map(first.map((record) => [record.index, record]))
  const isDifferent = second.some(({ index, name, color }) => {
    const other = known.get(index)
    return other && (other.name !== name || `${other.color}` !== `${color}`)
  })
  const offset = isDifferent ? Math.max(...known.keys()) : 0
  for (const record of second)
    known.set(record.index + offset, record)
  const component = (i: number) =>
    [...known.values()].map(({ color }) => color[i]!)
  const colormapLabel: ColorMap = {
    R: component(0),
    G: component(1),
    B: component(2),
    A: component(3),
    I: [...known.keys()],
    labels: [...known.values()].map(({ name }) => name),
  }
  return { offset, colormapLabel }
}
