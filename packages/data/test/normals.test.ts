import { expect, test } from "vitest"
import { getFacingDirection } from "#/meshes/normals"

test("a region faces the mean direction of its vertices", () => {
  const normals = [1, 0, 0, 0, 1, 0, -1, 0, 0]
  const side = Math.SQRT1_2
  const direction = getFacingDirection(normals, (vertex) => vertex < 2)!
  direction.forEach((value, i) => {
    expect(value).toBeCloseTo([side, side, 0][i]!)
  })
  expect(getFacingDirection(normals, () => false)).toBeUndefined()
  // Opposite sides: no direction is better than another
  expect(getFacingDirection(normals, (vertex) => vertex !== 1)).toBeUndefined()
})
