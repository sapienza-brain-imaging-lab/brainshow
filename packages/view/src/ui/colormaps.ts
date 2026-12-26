import { cmapper } from '@niivue/niivue'
// The same modules of the main entry
import { getSolidColor } from '../index'

/** Color maps of Niivue, so that the controls show what the views show */
export type ColormapGroup = { label: string; names: string[] }

const groups: ColormapGroup[] = [
  { label: 'Anatomy', names: ['gray', 'bone', 'copper', 'hotiron'] },
  {
    label: 'Positive values',
    names: [
      'redyell',
      'hot',
      'warm',
      'gold',
      'inferno',
      'magma',
      'plasma',
      'viridis',
      'cividis'
    ]
  },
  {
    label: 'Negative values',
    names: ['cool', 'winter', 'blue2cyan', 'electric_blue', 'afni_blues_inv']
  },
  { label: 'Single hue', names: ['red', 'green', 'blue', 'violet'] },
  { label: 'Rainbow', names: ['turbo', 'jet', 'hsv'] }
]

const available = new Set(cmapper.colormaps().map(String))

/** Only those that this version of Niivue has */
export const colormapGroups = groups
  .map(({ label, names }) => ({
    label,
    names: names.filter((name) => available.has(name))
  }))
  .filter(({ names }) => names.length > 0)

/** All the values in one color, for masks and regions */
export const solidColors = [
  '#ff453a',
  '#ff9f0a',
  '#ffd60a',
  '#32d74b',
  '#64d2ff',
  '#0a84ff',
  '#bf5af2',
  '#ff375f',
  '#ffffff'
]

const labels: Record<string, string> = {
  redyell: 'Red–yellow',
  hotiron: 'Hot iron',
  blue2cyan: 'Blue–cyan',
  electric_blue: 'Electric blue',
  afni_blues_inv: 'AFNI blues'
}

export const getColormapLabel = (name: string) => {
  const color = getSolidColor(name)
  if (color) return color
  const label = labels[name] ?? name.replaceAll('_', ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const luts = new Map<string, Uint8ClampedArray>()

/** 256 colors, as red, green, blue and alpha */
const getLut = (name: string) => {
  let lut = luts.get(name)
  if (lut) return lut
  const color = getSolidColor(name)
  if (color) {
    const rgb = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16))
    lut = new Uint8ClampedArray(256 * 4)
    for (let i = 0; i < 256; i++) lut.set([...rgb, 255], i * 4)
  } else lut = cmapper.colormap(available.has(name) ? name : 'gray')
  luts.set(name, lut)
  return lut
}

/** The color of a fraction of the range, from 0 to 1 */
export const getColorAt = (name: string, t: number) => {
  const i = Math.round(Math.min(Math.max(t, 0), 1) * 255) * 4
  const lut = getLut(name)
  return `rgb(${lut[i]} ${lut[i + 1]} ${lut[i + 2]})`
}

/** As a CSS background */
export const getGradient = (name: string) => {
  const stops = Array.from({ length: 16 }, (_, i) => getColorAt(name, i / 15))
  return `linear-gradient(to right, ${stops.join(', ')})`
}
