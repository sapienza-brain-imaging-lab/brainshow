import { expect, test } from "vitest"
import { type LUT, labelColorMap, renderLabels } from "#/images/lut"
import { allLabels, type LabelOptions } from "#/images/render"
import type { ImageFileContents } from "#/images/types"
import { readLabelNames } from "#/plugins/giftisurface"

const yellow = { r: 255, g: 255, b: 0, a: 255 }
// The background and three labels
const colors = Uint8ClampedArray.from([
  [0, 0, 0, 0],
  [200, 0, 0, 255],
  [0, 100, 0, 255],
  [0, 0, 40, 255],
].flat())

const render = (options: Partial<LabelOptions>) => {
  const output = new Uint8ClampedArray(colors.length)
  renderLabels(colors, { ...allLabels, ...options }, output)
  return [0, 1, 2, 3].map((i) => [...output.slice(i * 4, i * 4 + 4)])
}

test("labels can be hidden or darker", () => {
  expect(render({}).flat()).toEqual([...colors])
  expect(render({ visibleLabels: [2], brightness: 0.5 })).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 50, 0, 255],
    [0, 0, 0, 0],
  ])
})

test("the highlighted region is always shown, except for the background", () => {
  const highlight = { label: 1, color: yellow }
  expect(render({ visibleLabels: [], brightness: 0.5, highlight })).toEqual([
    [0, 0, 0, 0],
    [255, 255, 0, 255],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  expect(render({ highlight: { label: 0, color: yellow } }).flat()).toEqual([
    ...colors,
  ])
})

test("highlighting keeps the colors and the visibility that were chosen", () => {
  const lut: LUT = { lut: colors.slice(), min: 0, max: 3, labels: [] }
  const contents = { colormapLabel: lut } as unknown as ImageFileContents
  const table = labelColorMap(contents, () => {})
  const rendered = (label: number) => [
    ...(contents.colormapLabel as LUT).lut.slice(label * 4, label * 4 + 4),
  ]
  table.apply({ ...allLabels, visibleLabels: [2] })
  table.colormap.setLabelColor(1, { r: 1, g: 2, b: 3, a: 255 })
  expect(rendered(1)).toEqual([0, 0, 0, 0])

  const highlight = { label: 1, color: yellow }
  table.apply({ ...allLabels, visibleLabels: [2], highlight })
  expect(rendered(1)).toEqual([255, 255, 0, 255])
  expect(table.colormap.labels.map(({ visible }) => visible)).toEqual([
    false,
    true,
    false,
  ])
  table.apply(allLabels)
  expect(rendered(1)).toEqual([1, 2, 3, 255])
})

test("clones do not share their colors", () => {
  const lut: LUT = { lut: colors.slice(), min: 0, max: 3, labels: [] }
  const file = { colormapLabel: lut } as unknown as ImageFileContents
  const [first, second] = [{ ...file }, { ...file }]
  const table = labelColorMap(first, () => {})
  labelColorMap(second, () => {})
  table.apply({ ...allLabels, visibleLabels: [] })
  expect((first.colormapLabel as LUT).lut.every((c) => c === 0)).toBe(true)
  expect([...(second.colormapLabel as LUT).lut]).toEqual([...colors])
})

test("the names in GIFTI files can be plain text or CDATA", () => {
  const { buffer } = new TextEncoder().encode(
    `<GIFTI><LabelTable>
      <Label Key="0" Alpha="0">???</Label>
      <Label Key="11101" Red="1">Gyrus &amp; sulcus</Label>
      <Label Key="11102"><![CDATA[A & B]]></Label>
    </LabelTable><DataArray></DataArray></GIFTI>`,
  )
  expect([...readLabelNames(buffer)]).toEqual([
    [0, "???"],
    [11101, "Gyrus & sulcus"],
    [11102, "A & B"],
  ])
})
