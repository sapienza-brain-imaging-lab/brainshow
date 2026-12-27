import { createReadStream } from 'node:fs'
import { text } from 'node:stream/consumers'
import { createGunzip } from 'node:zlib'
import type { Metadata } from '../shared'

export type TableRow = Record<string, string>

async function readText(path: string) {
  const stream = createReadStream(path)
  if (!path.endsWith('.gz')) return text(stream)
  const gunzip = createGunzip()
  stream.on('error', (error) => gunzip.destroy(error))
  return text(stream.pipe(gunzip))
}

export async function readJson(path: string): Promise<Metadata> {
  return JSON.parse(await readText(path))
}

/** Cells of a TSV file, including the headers */
export const readRows = async (path: string) =>
  (await readText(path))
    .replace(/^\uFEFF/, '')
    .split(/\r\n?|\n/)
    .filter((row) => row.trim() !== '')
    .map((row) => row.split('\t').map((cell) => cell.trim()))

/**
 * The rows of a TSV file, without the missing values. The others are always text, as
 * codes can look like numbers, e.g. "001"
 */
export async function readTable(path: string): Promise<TableRow[]> {
  const [headers = [], ...rows] = await readRows(path)
  const missing = /^(n\/a|na|nan|)$/i
  return rows.map((row) =>
    Object.fromEntries(
      headers
        .map((header, column) => [header, row[column] ?? ''] as const)
        .filter(([, value]) => !missing.test(value))
    )
  )
}
