import { parse } from "csv-parse/browser/esm/sync"
import type { TableColumns, TableRecord } from "#/core"
import type { Fetcher } from "./fetch"

/** Given to the plugins, to download their files from the server of the client */
export interface FileLoaders {
  /** Only this one tells the progress */
  loadFile(url: string): Promise<ArrayBuffer>
  /** A table with tabs between its columns (TSV): the given ones must exist */
  loadTable<T extends TableColumns>(
    url: string,
    columns: T,
  ): Promise<TableRecord<T>[]>
  loadJson<T>(url: string): Promise<T>
}

/** They can be used without their object */
export function createLoaders(
  fetcher: Fetcher,
  signal: AbortSignal,
): FileLoaders {
  return {
    loadFile: (url) => fetcher.download(url, signal),
    loadTable: async (url, columns) =>
      parseTsv(await (await fetcher.fetch(url, signal)).text(), columns),
    loadJson: async (url) => (await fetcher.fetch(url, signal)).json(),
  }
}

function parseTsv<T extends TableColumns>(
  str: string,
  columns: T,
): TableRecord<T>[] {
  const headers = Object.keys(columns).reduce(
    (obj, key) => {
      obj[key] = false
      return obj
    },
    {} as Record<string, boolean>,
  )
  const records = parse<TableRecord<T>>(str, {
    columns: true,
    delimiter: "\t",
    bom: true,
    cast: (value, context) => {
      if (context.header) {
        headers[value] = true
        return value
      }
      if (columns[context.column] === "number") {
        return parseFloat(value)
      }
      return value
    },
  })
  for (const key of Object.keys(headers)) {
    if (!headers[key]) throw new Error(`Missing ${key} column in TSV file`)
  }
  return records
}
