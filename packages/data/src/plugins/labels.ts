import type { FileLoaders } from "#/client"
import type { TableRecord } from "#/core"
import type { ColorMap } from "#/images"

const bidsLabelColumns = {
  index: "number",
  name: "string",
} as const
type BidsLabel = TableRecord<typeof bidsLabelColumns> & { color?: string }

export async function loadLabels(
  { loadTable }: FileLoaders,
  url: string,
): Promise<ColorMap> {
  return createLabelColorMap(await loadTable(url, bidsLabelColumns))
}

/** Labels without a color get one that only depends on their index */
export function createLabelColorMap(table: BidsLabel[]): ColorMap {
  const expr = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i
  const records = table.filter(({ index }) => Number.isInteger(index))
  const colors = records.map(({ index, color }) => {
    const components = expr.exec(color ?? "")
    return components
      ? components.slice(1).map((component) => parseInt(component, 16))
      : defaultColor(index)
  })
  return {
    R: colors.map((color) => color[0]!),
    G: colors.map((color) => color[1]!),
    B: colors.map((color) => color[2]!),
    // Zero is always the background
    A: records.map(({ index }) => (index === 0 ? 0 : 255)),
    I: records.map(({ index }) => index),
    labels: records.map(({ name }) => name),
  }
}

/** Consecutive indices get very different hues */
function defaultColor(index: number) {
  const hue = (index * 137.508) % 360
  return [0, 8, 4].map((n) => {
    const k = (n + hue / 30) % 12
    const lightness = 0.55
    const value =
      lightness -
      0.75 * (1 - lightness) * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(value * 255)
  })
}
