/** What has been received of a file, after its decompression by the browser */
export interface DownloadProgress {
  readonly received: number
  /** In bytes; missing if the server does not tell it */
  readonly total?: number
  readonly isDone: boolean
}

/** Listeners are not called more often than this, in milliseconds */
const interval = 100

/** The files that a client has downloaded, or is downloading */
export class Downloads {
  private readonly downloads = new Map<string, DownloadProgress>()
  private readonly listeners = new Set<() => void>()
  private isScheduled = false

  /** The current download of a file, or the last one */
  get(url: string) {
    return this.downloads.get(url)
  }

  /** Gives the function that stops calling the listener */
  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Calls the listeners, after a while */
  notify() {
    if (this.isScheduled) return
    this.isScheduled = true
    setTimeout(() => {
      this.isScheduled = false
      for (const listener of [...this.listeners]) listener()
    }, interval)
  }

  /** Follows a download: if the same file is requested again, only the last one */
  track(url: string) {
    let current: DownloadProgress = { received: 0, isDone: false }
    const isLast = () => this.downloads.get(url) === current
    const update = (value: DownloadProgress) => {
      if (isLast()) this.downloads.set(url, value)
      current = value
      this.notify()
    }
    this.downloads.set(url, current)
    this.notify()
    return {
      receive(received: number, total?: number) {
        update({ received, total, isDone: false })
      },
      finish() {
        const { received } = current
        update({ received, total: received, isDone: true })
      },
      fail: () => {
        if (isLast()) this.downloads.delete(url)
        this.notify()
      }
    }
  }
}

/** The size of a response after its decompression, if known */
function getSize({ headers }: Response) {
  // The browser only tells the length of what is sent, which is compressed
  const size =
    headers.get('x-uncompressed-size') ??
    (headers.has('content-encoding') ? null : headers.get('content-length'))
  return Number(size) || undefined
}

/** Reads the whole body, telling how much of it has been received */
export async function readBody(
  response: Response,
  onProgress: (received: number, total?: number) => void
): Promise<ArrayBuffer> {
  let total = getSize(response)
  onProgress(0, total)
  if (!response.body) return response.arrayBuffer()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    received += value.length
    // The size was wrong, as for files compressed in more than one block
    if (total && received > total) total = undefined
    onProgress(received, total)
  }
  const data = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.length
  }
  return data.buffer
}
