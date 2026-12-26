import type { BrainLocation } from '@brainshow/data'
import type { Point } from './rotate'

/**
 * In degrees: 0, 0 is from behind, and 90, 0 from the left. The roll turns what is
 * seen around the line of sight, counterclockwise.
 */
export type Angles = readonly [
  azimuth: number,
  elevation: number,
  roll?: number
]

const degrees = 180 / Math.PI

export function getAngles([x, y, z]: BrainLocation): Angles {
  return [
    (Math.atan2(-x, -y) * degrees + 360) % 360,
    Math.atan2(z, Math.hypot(x, y)) * degrees
  ]
}

/** From -180 to 180 */
export const difference = (to: number, from: number) =>
  ((((to - from) % 360) + 540) % 360) - 180
const clamp = (value: number, limit: number) =>
  Math.min(limit, Math.max(-limit, value))

/** Beyond this angle, what faces a direction is not seen well */
const maxAngle = 40
/** How far the view can remain from a direction, when turning towards it */
const margin = 15
/** From exactly above or below, it is hard to recognize the brain */
const maxElevation = 60

/**
 * The closest view from which something that faces a direction is seen well,
 * or nothing if the current one is already good
 */
export function getCloserView(
  view: Angles,
  direction: BrainLocation
): Angles | undefined {
  const [azimuth, facedElevation] = getAngles(direction)
  const elevation = clamp(facedElevation, maxElevation)
  const turn = difference(view[0], azimuth)
  const cosine =
    Math.sin(view[1] / degrees) * Math.sin(elevation / degrees) +
    Math.cos(view[1] / degrees) *
      Math.cos(elevation / degrees) *
      Math.cos(turn / degrees)
  if (cosine >= Math.cos(maxAngle / degrees)) return
  // The closer to the vertical, the less the azimuth matters
  const turnMargin = margin / Math.cos(elevation / degrees)
  return [
    (azimuth + clamp(turn, turnMargin) + 360) % 360,
    clamp(elevation + clamp(view[1] - elevation, margin), maxElevation)
  ]
}

/** Intermediate view, for a progress from 0 to 1, along the shortest way */
export function interpolateAngles(
  from: Angles,
  to: Angles,
  progress: number
): Angles {
  // Starts and ends slowly
  const amount = progress * progress * (3 - 2 * progress)
  const turn = difference(to[0], from[0])
  const roll = from[2] ?? 0
  return [
    (from[0] + turn * amount + 360) % 360,
    from[1] + (to[1] - from[1]) * amount,
    roll + difference(to[2] ?? 0, roll) * amount
  ]
}

/** The angle of a drag around a center, as a roll: y grows downwards */
export function getRoll([x, y]: Point, from: Point, to: Point) {
  const angle = (point: Point) =>
    Math.atan2(y - point[1], point[0] - x) * degrees
  return difference(angle(to), angle(from))
}
