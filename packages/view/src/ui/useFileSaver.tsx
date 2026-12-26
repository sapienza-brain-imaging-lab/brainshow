import type { ExportedFile } from '@brainshow/data'
import { Text } from '@mantine/core'
import { type ReactNode, useState } from 'react'
import { saveFile, toFileName } from './saveFile'

/** Saves images as files; the error is to be shown next to the button */
export function useFileSaver() {
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<string>()
  const save = async (prepare: () => ExportedFile, name: string) => {
    setIsSaving(true)
    setFailure(undefined)
    try {
      const { extension, content } = prepare()
      const type = extension.endsWith('.gz')
        ? 'application/gzip'
        : 'application/octet-stream'
      await saveFile(content, `${toFileName(name)}.${extension}`, type)
    } catch (error) {
      console.error(error)
      setFailure((error as Error).message)
    }
    setIsSaving(false)
  }
  const error: ReactNode = failure && (
    <Text size="xs" c="red">
      It could not be saved: {failure}
    </Text>
  )
  return { save, isSaving, error }
}
