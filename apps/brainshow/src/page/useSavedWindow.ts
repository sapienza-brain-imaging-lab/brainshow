import { useEffect, useState } from 'react'
import { decodeWindow, type SavedWindow } from './saved'

/** A window that somebody has shared */
export type RequestedWindow = {
  /** As it is in the address; empty if there is none */
  text: string
  /** Missing if the text cannot be read */
  content?: SavedWindow
}

/**
 * What a text of an address says: see encodeWindow(). It is undefined until it has
 * been read.
 */
export function useSavedWindow(text: string) {
  const [saved, setSaved] = useState<RequestedWindow>()
  useEffect(() => {
    let isCurrent = true
    decodeWindow(text).then(
      (content) => isCurrent && setSaved({ text, content })
    )
    return () => {
      isCurrent = false
    }
  }, [text])
  return text === '' ? noWindow : saved?.text === text ? saved : undefined
}

const noWindow: RequestedWindow = { text: '' }
