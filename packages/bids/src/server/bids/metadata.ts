import { basename, join } from 'node:path'
import type { Metadata, Scan, Session, Subject, Task } from '../../shared'
import { logger } from '../logger'
import { readJson, readTable, type TableRow } from '../readers'

async function findRow(
  path: string,
  key: string,
  matches: (value: string) => boolean
): Promise<Metadata> {
  let rows: TableRow[]
  try {
    rows = await readTable(path)
  } catch {
    return {} // these tables are optional
  }
  const { [key]: _, ...metadata } =
    rows.find((row) => matches(String(row[key] ?? ''))) ?? {}
  return metadata
}

export const readSubjectMetadata = (root: string, { name }: Subject) =>
  findRow(
    join(root, 'participants.tsv'),
    'participant_id',
    (id) => id === `sub-${name}` || id === name
  )

export const readSessionMetadata = (root: string, { subject, name }: Session) =>
  findRow(
    join(root, `sub-${subject}`, `sub-${subject}_sessions.tsv`),
    'session_id',
    (id) => id === `ses-${name}` || id === name
  )

export const readTaskMetadata = (root: string, { name }: Task) =>
  readJson(join(root, `task-${name}_bold.json`)).catch(() => ({}))

export async function readScanMetadata(root: string, scan: Scan) {
  const { subject, session, path } = scan
  if (!subject) return {} // e.g. the results of a group
  const folder = session
    ? join(`sub-${subject}`, `ses-${session}`)
    : `sub-${subject}`
  const prefix = session ? `sub-${subject}_ses-${session}` : `sub-${subject}`
  return findRow(
    join(root, folder, `${prefix}_scans.tsv`),
    'filename',
    (filename) => basename(filename) === basename(path)
  )
}

/** Merges the sidecars: the first ones are the most specific and prevail */
export async function readSidecars(paths: string[]): Promise<Metadata> {
  const contents = await Promise.all(
    paths.map((path) =>
      readJson(path).catch((error) => {
        logger.warn(`Cannot read sidecar ${path}: ${error.message}`)
        return {}
      })
    )
  )
  return Object.assign({}, ...contents.reverse())
}
