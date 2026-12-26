import { cmapper } from '@niivue/niivue'

const solidPrefix = 'solid:'

/** The name of a color map with a single color, e.g. "#ff0000" */
export const getSolidColormap = (color: string) => `${solidPrefix}${color}`

export const getSolidColor = (name: string) =>
  name.startsWith(solidPrefix) ? name.slice(solidPrefix.length) : undefined

const known = new Set<string>()

/** Niivue does not have the color maps with a single color: they are added */
export function prepareColormap(name: string) {
  const color = getSolidColor(name)
  if (!color || known.has(name)) return name
  known.add(name)
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(color.slice(i, i + 2), 16)
  ) as [number, number, number]
  cmapper.addColormap(name, {
    R: [r, r, r],
    G: [g, g, g],
    B: [b, b, b],
    // As in the others, the lowest value is transparent
    A: [0, 255, 255],
    I: [0, 1, 255]
  })
  return name
}
