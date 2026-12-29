import { readRows, readSidecars } from '@brainshow/bids/server'
import type { GlmContents } from '../types'

/** The contents of the files of a model, apart from its data */
export async function readModel(
  paths: Record<string, string>
): Promise<GlmContents> {
  const read = (name: string) =>
    paths[name] === undefined ? undefined : readRows(paths[name])
  const [design, info, adjusted, filtered, events, rows] = await Promise.all([
    readRows(paths.design!),
    paths.info === undefined ? undefined : readSidecars([paths.info]),
    read('adjusted'),
    read('filtered'),
    read('events'),
    read('rows')
  ])
  return { design, info, adjusted, filtered, events, rows }
}
