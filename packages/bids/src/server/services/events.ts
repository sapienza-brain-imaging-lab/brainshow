import type { Params } from 'feathers'
import type { DatasetChange } from '../../shared'
import type { RequestHeaders } from '../access/types'

/** The datasets that can be seen, at least in part, by whoever sent a request */
export type GetDatasetIds = (headers: RequestHeaders) => Promise<Set<string>>

type Client = {
  headers: RequestHeaders
  send(message: string): void
  visible: Set<string>
}

/**
 * Server-sent events, in the format used by the Feathers client. The standard
 * SseService does not notice when clients disconnect.
 */
export class EventService {
  // Feathers adds its own "listeners" to services
  private readonly clients = new Set<Client>()

  constructor(private readonly getDatasetIds: GetDatasetIds) {}

  get size() {
    return this.clients.size
  }

  async find({ headers = {} }: Params & { headers?: RequestHeaders } = {}) {
    let cleanup = () => {}
    const visible = await this.getDatasetIds(headers)
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const encoder = new TextEncoder()
        const send = (message: string) =>
          controller.enqueue(encoder.encode(message))
        // Prevents proxies and tunnels from closing an idle connection
        const ping = setInterval(() => send(': ping\n\n'), 25_000)
        const client = { headers, send, visible }
        this.clients.add(client)
        cleanup = () => {
          clearInterval(ping)
          this.clients.delete(client)
        }
        send(format('connected', {}, 'events'))
      },
      cancel: () => cleanup()
    })
    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        // Otherwise nginx would hold the events back
        'x-accel-buffering': 'no'
      }
    })
  }

  /**
   * Only tells those who can see the dataset, or could until now: permissions
   * may have changed since they connected
   */
  async publish(event: 'indexed' | 'removed', change: DatasetChange) {
    const message = format(event, change, 'bids/datasets')
    await Promise.all(
      [...this.clients].map(async (client) => {
        const previous = client.visible
        client.visible = await this.getDatasetIds(client.headers).catch(
          () => new Set<string>()
        )
        // It may have left in the meantime
        if (!this.clients.has(client)) return
        if (previous.has(change.id) || client.visible.has(change.id))
          client.send(message)
      })
    )
  }
}

const format = (event: string, data: object, path: string) =>
  `data: ${JSON.stringify({ event, data, path })}\n\n`
