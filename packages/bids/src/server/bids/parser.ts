import { basename, dirname } from 'node:path'
import {
  type BidsDataType,
  type BidsFile,
  bidsEntityMap,
  getBidsEntities
} from '../../shared'
import { numericEntities } from '../../shared/bids'
import { logger } from '../logger'
import { validate } from './validators'

export type ParsedFile = BidsFile & {
  path: string
  /** Folder containing the file: "" for the root of the dataset */
  parent: string
  dataType: BidsDataType
}

/** Parses a path relative to the dataset; undefined if it is not a BIDS path */
export function parsePath(path: string): ParsedFile | undefined {
  const { derivative, type } = validate(`/${path}`)
  if (type === 'none') return

  const [name, ...extensions] = basename(path).split('.')
  if (extensions.at(-1) === 'gz') extensions.pop()
  const extension = extensions.join('.')
  const fragments = name!.split('_')
  const suffix = fragments.pop()!
  const entities: Record<string, string | number> = {}
  // Unlike the subject, it is not repeated in the name of the file
  const group = /^derivatives\/[^/]+\/group-([^/]+)\//.exec(path)?.[1]
  if (group) entities.group = group
  for (const fragment of fragments) {
    const separator = fragment.indexOf('-')
    if (separator <= 0) continue
    const entity = bidsEntityMap[fragment.slice(0, separator)]
    const value = fragment.slice(separator + 1)
    if (!entity) logger.warn(`Unknown BIDS entity in ${path}: ${fragment}`)
    else if (value) {
      const number = numericEntities.has(entity) ? Number(value) : Number.NaN
      entities[entity] = Number.isNaN(number) ? value : number
    }
  }

  const parent = dirname(path)
  return {
    ...getBidsEntities(entities),
    derivative,
    type,
    suffix,
    extension,
    path,
    parent: parent === '.' ? '' : parent,
    dataType: getDataType(extension)
  }
}

function getDataType(extension: string): BidsDataType {
  if (extension === 'json') return 'json'
  if (extension === 'tsv') return 'table'
  if (extension === 'surf.gii') return 'surface'
  if (/(^|\.)(nii|gii)$/.test(extension)) return 'image'
  return 'other'
}
