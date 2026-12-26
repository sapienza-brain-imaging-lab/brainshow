type Expiring<T> = T & { expires: number }

/** Values that are forgotten after some time; the oldest ones, if too many */
export class ExpiringMap<T extends object> {
  private readonly items = new Map<string, Expiring<T>>()

  constructor(
    readonly seconds: number,
    readonly maxSize = 10_000
  ) {}

  get(key: string | undefined) {
    const item = key === undefined ? undefined : this.items.get(key)
    return item && item.expires > Date.now() ? item : undefined
  }

  set(key: string, value: T) {
    const now = Date.now()
    // Items are sorted by expiration, because it is always the same interval
    for (const [oldKey, { expires }] of this.items) {
      if (expires > now && this.items.size < this.maxSize) break
      this.items.delete(oldKey)
    }
    this.items.set(key, { ...value, expires: now + this.seconds * 1000 })
  }

  delete(key: string | undefined) {
    if (key !== undefined) this.items.delete(key)
  }

  /** Only keeps the most recent items among those that satisfy a condition */
  limit(count: number, condition: (item: T) => boolean) {
    const keys = [...this.items]
      .filter(([, item]) => condition(item))
      .map(([key]) => key)
    for (const key of keys.slice(0, -count)) this.items.delete(key)
  }
}
