import { createReadStream } from 'node:fs'
import { text } from 'node:stream/consumers'
import { createGunzip } from 'node:zlib'
import type { Metadata } from '../shared'

export type TableRow = Record<string, string | number>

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

export async function readTable(path: string): Promise<TableRow[]> {
  const rows = await readRows(path)
  const headers = rows.shift() ?? []
  const missing = /^(n\/a|na|nan|)$/i
  const isNumeric = headers.map((_, column) =>
    rows.every(
      (row) =>
        missing.test(row[column] ?? '') || !Number.isNaN(Number(row[column]))
    )
  )
  return rows.map((row) => {
    const record: TableRow = {}
    headers.forEach((header, column) => {
      const value = row[column] ?? ''
      if (!missing.test(value))
        record[header] = isNumeric[column] ? Number(value) : value
    })
    return record
  })
}
