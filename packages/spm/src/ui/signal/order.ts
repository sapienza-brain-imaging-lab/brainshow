/**
 * The conditions of a model in the order that was chosen, which can also have those
 * of other models; the ones that it does not have are the last
 */
export const sortConditions = (conditions: string[], order: string[]) => [
  ...order.filter((name) => conditions.includes(name)),
  ...conditions.filter((name) => !order.includes(name))
]

/**
 * The new order after moving a condition to the place of another one, among those
 * of a model, as they are sorted. The conditions of other models that have not moved
 * keep their order.
 */
export function moveCondition(
  order: string[],
  sorted: string[],
  from: number,
  to: number
) {
  const moved = sorted[from]!
  const others = [...new Set([...order, ...sorted])].filter(
    (name) => name !== moved
  )
  const place = others.indexOf(sorted[to]!) + (to > from ? 1 : 0)
  return [...others.slice(0, place), moved, ...others.slice(place)]
}
