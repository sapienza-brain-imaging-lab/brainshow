import type { Params } from 'feathers'
import type { Knex } from 'knex'
import type { TableName } from '../database'
import { TableService } from './table'

/** Adds the metadata found in the dataset when getting a single record */
export class MetadataService<
  T extends { id: string; datasetId: string }
> extends TableService<T> {
  constructor(
    db: Knex,
    table: TableName,
    defaultSort: string[],
    readonly readMetadata: (rootFolder: string, record: T) => Promise<object>
  ) {
    super(db, table, defaultSort)
  }

  override async get(id: string, params: Params = {}): Promise<T> {
    const record = (await super.get(id, params)) as T
    const rootFolder = await this.rootFolder(record.datasetId)
    return { ...record, metadata: await this.readMetadata(rootFolder, record) }
  }
}
