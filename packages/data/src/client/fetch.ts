import { type Downloads, readBody } from "./progress"

export type Headers = Readonly<Record<string, string>>

/** Sends the requests of a client */
export class Fetcher {
  constructor(
    private readonly baseUrl: string,
    private readonly headers: Headers,
    private readonly downloads: Downloads,
  ) {}

  async fetch(url: string, signal: AbortSignal) {
    const { headers } = this
    const response = await fetch(this.baseUrl + url, { headers, signal })
    if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`)
    return response
  }

  /** For images and surfaces: the other files are small */
  async download(url: string, signal: AbortSignal) {
    const download = this.downloads.track(url)
    try {
      const response = await this.fetch(url, signal)
      const data = await readBody(response, download.receive)
      download.finish()
      return data
    } catch (error) {
      download.fail()
      throw error
    }
  }
}
