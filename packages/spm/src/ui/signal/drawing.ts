import { getStep, saveFile, toFileName } from '@brainshow/view/ui'

/**
 * They are different also for who is color blind: the first ones, more than the
 * others. In OKLab, their distances are at least 0.1 with any kind of dichromacy.
 */
const palette = [
  '#59dbf9',
  '#a35e16',
  '#6a73fb',
  '#f8bd2c',
  '#e86b97',
  '#cbeab3',
  '#7d5fad',
  '#b29b37'
]

/** Those after the last color are all gray, rather than like others */
export const getColor = (index: number) => palette[index] ?? '#8c8c8c'

/** Of what is behind a plot */
export const backgroundColor = 'var(--mantine-color-body)'

export const fontSize = 12
const fontFamily = 'Helvetica, Arial, sans-serif'
export const textStyle = { fontSize, fontFamily }

let context: CanvasRenderingContext2D | null = null

export function getTextWidth(text: string) {
  context ??= document.createElement('canvas').getContext('2d')
  if (!context) return 0
  context.font = `${fontSize}px ${fontFamily}`
  return context.measureText(text).width
}

/** From data to pixels */
export const createScale =
  ([min, max]: readonly [number, number], [start, end]: [number, number]) =>
  (value: number) =>
    start + ((value - min) / (max - min || 1)) * (end - start)

/** Round values in a range, with about the given number of steps */
export function getTicks(min: number, max: number, steps: number) {
  const step = getStep(max - min, Math.max(1, steps))
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
  const first = Math.ceil(min / step - 1e-9)
  const last = Math.floor(max / step + 1e-9)
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    // Without a negative zero
    const value = (first + i) * step || 0
    return { value, label: value.toFixed(digits) }
  })
}

/** What is drawn, as an independent file, with a transparent background */
function toSvg(element: SVGSVGElement) {
  const copy = element.cloneNode(true) as SVGSVGElement
  for (const child of copy.querySelectorAll('[data-screen-only]'))
    child.remove()
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.style.color = 'black'
  const text = new XMLSerializer().serializeToString(copy)
  return text
    .replaceAll('currentColor', 'black')
    .replaceAll(backgroundColor, 'white')
}

const svgType = 'image/svg+xml'

export const savePlot = (element: SVGSVGElement, name: string) =>
  saveFile(
    new Blob([toSvg(element)], { type: svgType }),
    `${toFileName(name)}.svg`,
    svgType
  )

/** Large enough to be printed */
const pictureScale = 4

async function toPng(element: SVGSVGElement) {
  const picture = new Image()
  picture.src = `data:${svgType},${encodeURIComponent(toSvg(element))}`
  await picture.decode()
  const canvas = document.createElement('canvas')
  canvas.width = element.width.baseVal.value * pictureScale
  canvas.height = element.height.baseVal.value * pictureScale
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error('The picture is too large'))
    )
  )
}

/** The picture is not ready yet, but the browser only accepts it after a click */
export const copyPlot = (element: SVGSVGElement) =>
  navigator.clipboard.write([
    new ClipboardItem({ 'image/png': toPng(element) })
  ])
