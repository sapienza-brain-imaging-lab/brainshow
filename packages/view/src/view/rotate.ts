/** In pixels: y grows downwards */
export type Point = readonly [x: number, y: number]

/** Turns a vector counterclockwise, as it is seen on the screen */
export function rotate([x, y]: Point, degrees: number): Point {
  const angle = (degrees * Math.PI) / 180
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  return [x * cos + y * sin, y * cos - x * sin]
}
