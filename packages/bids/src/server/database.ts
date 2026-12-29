import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import knex, { type Knex } from 'knex'
import { bidsEntities, type Metadata } from '../shared'
import { numericEntities } from '../shared/bids'

/** To be increased whenever the tables or the content of the index change */
const SCHEMA_VERSION = 13

const entityColumns = Object.fromEntries(
  bidsEntities.map((key) => [
    key,
    numericEntities.has(key) ? 'integer' : 'text'
  ])
)
const fileColumns = {
  id: 'text',
  datasetId: 'text',
  subjectId: 'text',
  sessionId: 'text',
  taskId: 'text',
  path: 'text',
  derivative: 'text',
  type: 'text',
  suffix: 'text',
  extension: 'text',
  dataType: 'text',
  ...entityColumns
}

export const tables = {
  datasets: {
    id: 'text',
    name: 'text',
    rootFolder: 'text',
    derivative: 'text',
    links: 'text'
  },
  subjects: { id: 'text', datasetId: 'text', name: 'text' },
  sessions: {
    id: 'text',
    datasetId: 'text',
    name: 'text',
    subject: 'text',
    subjectId: 'text'
  },
  tasks: { id: 'text', datasetId: 'text', name: 'text' },
  files: fileColumns,
  scans: {
    ...fileColumns,
    fileId: 'text',
    layer: 'text',
    originalId: 'text',
    sidecarIds: 'text',
    eventsId: 'text',
    confoundsId: 'text',
    labelsId: 'text',
    otherHemisphereId: 'text',
    fiducialId: 'text',
    rightFiducialId: 'text',
    coordinateSpace: 'text',
    topology: 'text',
    fiducialSpace: 'text',
    resultType: 'text',
    resultId: 'text'
  },
  results: { ...fileColumns, resultType: 'text', files: 'text' }
} satisfies Record<string, Record<string, string>>

export type TableName = keyof typeof tables

const indices: [TableName, string[]][] = [
  ['subjects', ['datasetId', 'name']],
  ['sessions', ['datasetId', 'subject', 'name']],
  ['tasks', ['datasetId', 'name']],
  ['files', ['datasetId', 'path']],
  ['scans', ['datasetId', 'path']],
  ['scans', ['subjectId', 'path']],
  ['scans', ['suffix']],
  ['results', ['datasetId', 'path']]
]

const jsonColumns: Partial<Record<TableName, string[]>> = {
  datasets: ['derivative', 'links'],
  scans: ['sidecarIds'],
  results: ['files']
}
const isJson = (table: TableName, column: string) =>
  !!jsonColumns[table]?.includes(column)

type Row = Record<string, string | number | null>

export function toRow(table: TableName, record: Metadata): Row {
  return Object.fromEntries(
    Object.keys(tables[table]).map((column) => {
      const value = record[column] ?? null
      return [
        column,
        isJson(table, column) && value !== null ? JSON.stringify(value) : value
      ]
    })
  )
}

/** Like in the original documents, missing values are omitted */
export function fromRow<T>(table: TableName, row: Metadata): T {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([, value]) => value !== null)
      .map(([column, value]) => [
        column,
        isJson(table, column) ? JSON.parse(value) : value
      ])
  ) as T
}

export async function openDatabase(filename: string): Promise<Knex> {
  if (filename !== ':memory:')
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 })
  const db = knex({
    client: 'better-sqlite3',
    connection: { filename },
    useNullAsDefault: true,
    // A database in memory would be lost if its only connection was closed
    pool: { min: 1, max: 1, idleTimeoutMillis: 2 ** 31 - 1 }
  })
  await db.raw('PRAGMA journal_mode = WAL')
  const [{ user_version: version }] = await db.raw('PRAGMA user_version')
  if (version !== SCHEMA_VERSION) await createTables(db)
  // Not caches, unlike the other tables: they must never be dropped.
  // Root datasets added while running, and derivatives outside of their root
  if (!(await db.schema.hasTable('monitored')))
    await db.schema.createTable('monitored', (table) => {
      table.text('path').primary()
    })
  if (!(await db.schema.hasTable('linked')))
    await db.schema.createTable('linked', (table) => {
      table.text('path').primary()
      table.text('root').notNullable()
    })
  return db
}

/** These tables are just a cache of the folders: no need for migrations */
function createTables(db: Knex) {
  return db.transaction(async (trx) => {
    // Of previous versions
    await trx.schema.dropTableIfExists('excluded')
    await trx.schema.dropTableIfExists('glmresults')
    for (const [name, columns] of Object.entries(tables)) {
      await trx.schema.dropTableIfExists(name)
      await trx.schema.createTable(name, (table) => {
        for (const [column, type] of Object.entries(columns)) {
          const builder =
            type === 'integer' ? table.integer(column) : table.text(column)
          if (column === 'id') builder.primary()
        }
      })
    }
    for (const [name, columns] of indices)
      await trx.schema.alterTable(name, (table) => {
        table.index(columns)
      })
    await trx.raw(`PRAGMA user_version = ${SCHEMA_VERSION}`)
  })
}

/**
 * Makes the records of a dataset equal to the given ones, only writing the
 * differences. Returns the number of records added, changed and removed.
 */
export async function syncTable(
  trx: Knex.Transaction,
  table: TableName,
  datasetId: string,
  records: Metadata[]
) {
  const serialize = (row: Row) =>
    JSON.stringify(Object.keys(tables[table]).map((column) => row[column]))
  const existing = new Map<string, string>()
  for (const row of await trx(table).where({ datasetId }))
    existing.set(row.id, serialize(row))

  const added: Row[] = []
  const changed: Row[] = []
  for (const record of records) {
    const row = toRow(table, record)
    const previous = existing.get(record.id)
    existing.delete(record.id)
    if (previous === undefined) added.push(row)
    else if (previous !== serialize(row)) changed.push(row)
  }
  const removed = [...existing.keys()]

  for (const ids of chunks(removed))
    await trx(table).whereIn('id', ids).delete()
  for (const { id, ...values } of changed)
    await trx(table).where({ id }).update(values)
  for (const rows of chunks(added)) await trx(table).insert(rows)
  return {
    added: added.length,
    changed: changed.length,
    removed: removed.length
  }
}

function* chunks<T>(items: T[], size = 200) {
  for (let i = 0; i < items.length; i += size) yield items.slice(i, i + size)
}
