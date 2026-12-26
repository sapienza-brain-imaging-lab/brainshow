import { createHash } from 'node:crypto'

/** IDs only depend on paths, so that they survive a rebuild of the database */
export const makeId = (...parts: string[]) =>
  createHash('sha256').update(parts.join('\0')).digest('hex').slice(0, 24)
