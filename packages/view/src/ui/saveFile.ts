type FilePicker = (options: {
  suggestedName: string
  types: { accept: Record<string, string[]> }[]
}) => Promise<FileSystemFileHandle>

/** Where the browser cannot ask for a name, the file goes to the downloads */
export async function saveFile(
  content: Blob | Promise<Blob>,
  suggestedName: string,
  mimeType: string
) {
  const { showSaveFilePicker } = window as { showSaveFilePicker?: FilePicker }
  const extension = suggestedName.slice(suggestedName.lastIndexOf('.'))
  if (!showSaveFilePicker) {
    const url = URL.createObjectURL(await content)
    const link = document.createElement('a')
    link.href = url
    link.download = suggestedName
    link.click()
    // Not at once: the download may not have started
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return
  }
  try {
    const handle = await showSaveFilePicker({
      suggestedName,
      types: [{ accept: { [mimeType]: [extension] } }]
    })
    const file = await handle.createWritable()
    await file.write(await content)
    await file.close()
  } catch (error) {
    // The user has closed the dialog
    if ((error as Error).name !== 'AbortError') throw error
  }
}

/** Names can have spaces, or symbols that are not for files */
export const toFileName = (name: string) => name.replace(/[^\w-]+/g, '_')
