import { useEffect, useRef } from 'react'
import type { ViewSetting } from '#/view'

export const same = <T>(value: T) => value

/**
 * Keeps a setting of the panel equal to a value, which also changes when the
 * user does something in the panel. While a surface is rotated, the values that
 * come back are already old: the panel must not follow them.
 */
export function useViewSetting<T>(
  setting: ViewSetting<T>,
  value: T,
  onChange: (value: T) => void,
  /** From the value to the setting, and vice versa */
  convert: (value: T) => T = same
) {
  /** Those that have not come back yet, as text */
  const sent = useRef<string[]>([])
  const latest = useRef(onChange)
  latest.current = onChange
  useEffect(() => {
    setting.callback = (setting) => {
      const value = convert(setting)
      sent.current.push(JSON.stringify(value))
      latest.current(value)
    }
    return () => {
      setting.callback = undefined
      sent.current = []
    }
  }, [setting, convert])
  const text = JSON.stringify(value)
  useEffect(() => {
    const index = sent.current.indexOf(text)
    sent.current = index < 0 ? [] : sent.current.slice(index + 1)
    if (sent.current.length === 0) setting.set(convert(JSON.parse(text)))
  }, [setting, convert, text])
}
