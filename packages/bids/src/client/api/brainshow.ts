import {
  type BrainshowClient,
  type BrainshowClientOptions,
  cifti2Plugin,
  createBrainshowClient,
  giftiPlugin,
  niftiPlugin
} from '@brainshow/data'
import type { BidsClient } from './client'

/** All the formats of the scans */
export const defaultBrainshowPlugins = [niftiPlugin, cifti2Plugin, giftiPlugin]

/**
 * Client of @brainshow/data that loads its files from a server. BidsProvider
 * creates it, unless it is given one, e.g. with some hooks.
 */
export function createBidsBrainshowClient(
  { apiUrl, headers }: Pick<BidsClient, 'apiUrl' | 'headers'>,
  {
    plugins = defaultBrainshowPlugins,
    imageLoadHooks
  }: Partial<Pick<BrainshowClientOptions, 'plugins' | 'imageLoadHooks'>> = {}
): BrainshowClient {
  // The headers are those of the client, which change with the access code
  return createBrainshowClient({
    baseUrl: apiUrl,
    headers,
    plugins,
    imageLoadHooks
  })
}
