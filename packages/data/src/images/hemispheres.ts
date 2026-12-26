import { joinLabels } from './lut'
import type { ImageFileContents } from './types'

/** An image whose hemispheres are in two files becomes like those with both */
export function joinHemispheres(
  left: ImageFileContents,
  right: ImageFileContents,
  name: string
): ImageFileContents {
  const { L, R } = { L: left.surface.L, R: right.surface.R }
  if (!L || !R || left.surface.R || right.surface.L)
    throw new Error(`The files of ${name} are not those of the two hemispheres`)
  if (left.numFrames !== right.numFrames)
    throw new Error(`The hemispheres of ${name} have different frames`)
  const { colormapLabel, offset } = joinLabels(
    left.colormapLabel,
    right.colormapLabel
  )
  return {
    ...left,
    colormapLabel,
    surface: {
      L,
      R: offset
        ? {
            ...R,
            loadData: async (frame, output) => {
              const values = await R.loadData(frame, output)
              for (let i = 0; i < values.length; i++)
                if (values[i]) values[i]! += offset
              return values
            }
          }
        : R
    }
  }
}
