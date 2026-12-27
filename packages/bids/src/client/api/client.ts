import { feathers, type Paginated } from 'feathers'
import { fetchClient } from 'feathers/client'
import type {
  BidsService,
  BidsServices,
  DatasetChange,
  MonitoredDataset,
  QuerySyntax
} from '../../shared'
import { type AuthClient, createAuthClient } from './auth'

export type { Paginated } from 'feathers'

export interface ReadService<T> {
  find(params?: {
    query?: QuerySyntax<T>
    connection?: RequestInit
  }): Promise<Paginated<T>>
  get(id: string, params?: { connection?: RequestInit }): Promise<T>
}

type BidsClientServices = {
  [K in keyof BidsServices]: ReadService<BidsServices[K]>
}

export interface BidsClient {
  /** Address of the services */
  apiUrl: string
  /** Added to all the requests; changed by auth.setAuthorization() */
  readonly headers: Readonly<Record<string, string>>
  auth: AuthClient
  service<S extends BidsService>(name: S): ReadService<BidsServices[S]>
  /** The contents of a file */
  readText(fileId: string, signal?: AbortSignal): Promise<string>
  /**
   * Asks the server to look for changes in the files of a root dataset, for
   * when it does not notice them, e.g. in network folders
   */
  refresh(datasetId: string): Promise<{ id: string }>
  /** Changes the datasets monitored by the server, if the user is allowed to */
  monitored: {
    /** Root datasets with their derivatives */
    list(signal?: AbortSignal): Promise<MonitoredDataset[]>
    /**
     * Adds a root dataset with its derivatives, or a derivative which is in
     * another folder, given the full path on the server. Returns the root.
     * A derivative needs the ID of its root.
     */
    add(path: string, datasetId?: string): Promise<MonitoredDataset>
    /**
     * Removes a root dataset with its derivatives, or a derivative which is in
     * another folder. No files are deleted.
     */
    remove(id: string): Promise<{ id: string; path: string }>
  }
  /**
   * Changes the derivatives of a dataset, if its canEdit is true: unlike above,
   * also who cannot change the list of datasets can do it
   */
  derivatives: {
    /** Given the full path on the server, outside of the dataset */
    add(datasetId: string, path: string): Promise<unknown>
    /** Given the name of its folder, if it is linked */
    remove(datasetId: string, name: string): Promise<unknown>
  }
  /**
   * Listens to changes in the datasets. The connection is restored by itself:
   * since changes may have been missed meanwhile, onChange is then called
   * without arguments. Returns a function that stops listening.
   */
  listen(onChange: (change?: DatasetChange) => void): () => void
}

/**
 * Folder in which the server publishes the app, according to the <base> element
 * of the page: "/folder", or empty for the root of the website
 */
export function getBasePath() {
  if (typeof document === 'undefined') return ''
  const base = document.querySelector('base')
  return base ? new URL(base.href).pathname.replace(/\/+$/, '') : ''
}

/**
 * Client for a server of @brainshow/bids. The address is only needed if the page is not
 * served by the same server, e.g. in scripts: browsers only allow the same one.
 */
export function createBidsClient(serverUrl = getBasePath()): BidsClient {
  const apiUrl = `${serverUrl}/api`
  const app = feathers<
    BidsClientServices & {
      'bids/monitored': any
      'bids/derivatives': any
      'bids/refresh': any
    }
  >()
  const headers: Record<string, string> = {}
  const fetchWithHeaders = (url: string, init: RequestInit = {}) => {
    const merged = new Headers(init.headers)
    for (const name in headers) merged.set(name, headers[name]!)
    return fetch(url, { ...init, headers: merged })
  }
  app.configure(
    fetchClient(fetchWithHeaders as typeof fetch, { baseUrl: apiUrl })
  )

  return {
    apiUrl,
    headers,
    auth: createAuthClient(serverUrl, headers),
    service: <S extends BidsService>(name: S) =>
      app.service(name) as unknown as ReadService<BidsServices[S]>,
    readText: async (fileId, signal) => {
      const response = await fetchWithHeaders(
        `${apiUrl}/bids/files/${fileId}`,
        { signal }
      )
      if (!response.ok)
        throw Object.assign(new Error('This file cannot be read'), {
          code: response.status
        })
      return response.text()
    },
    refresh: (id) => app.service('bids/refresh').create({ id }),
    monitored: {
      list: (signal) =>
        app.service('bids/monitored').find({ connection: { signal } }),
      add: (path, datasetId) =>
        app.service('bids/monitored').create({ path, datasetId }),
      remove: (id) => app.service('bids/monitored').remove(id)
    },
    derivatives: {
      add: (datasetId, path) =>
        app.service('bids/derivatives').create({ datasetId, path }),
      remove: (datasetId, name) =>
        app.service('bids/derivatives').remove(name, { query: { datasetId } })
    },
    listen: (onChange) => {
      const source = new EventSource(`${apiUrl}/events`)
      let connected = false
      source.onopen = () => {
        if (connected) onChange()
        connected = true
      }
      source.onmessage = ({ data }) => {
        const message = JSON.parse(data)
        if (['indexed', 'removed'].includes(message.event))
          onChange(message.data)
      }
      return () => source.close()
    }
  }
}
