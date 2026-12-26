/** A value that can be shared, also outside of React, and that tells its changes */
export interface Store<T> {
  get(): T
  set(value: T | ((current: T) => T)): void
  /** Gives the function that stops it */
  subscribe(listener: () => void): () => void
}

export function createStore<T>(initial: T): Store<T> {
  let current = initial
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    set: (value) => {
      const next =
        typeof value === 'function'
          ? (value as (current: T) => T)(current)
          : value
      if (Object.is(next, current)) return
      current = next
      for (const listener of [...listeners]) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}
