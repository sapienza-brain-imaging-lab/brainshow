import { arrayEqual } from './arrayEqual'
import type { ViewSetting } from './types'

/** Some numbers that both the app and the user can change */
export class Setting<T extends readonly (number | undefined)[]>
  implements ViewSetting<T>
{
  callback?: (value: T) => void

  constructor(
    readonly get: () => T,
    private readonly apply: (value: T) => void
  ) {}

  set(value: T) {
    const isNew = !arrayEqual([...value], [...this.get()])
    if (isNew) this.apply(value)
    return isNew
  }

  /** On behalf of the user: whoever has to follow is told */
  change(value: T) {
    if (this.set(value)) this.callback?.(this.get())
  }
}
