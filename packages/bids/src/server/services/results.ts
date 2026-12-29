import { join } from 'node:path'
import type { Params } from 'feathers'
import type { Knex } from 'knex'
import type { Result } from '../../shared'
import type { ResultTypes } from '../bids'
import { TableService } from './table'

/** Adds the contents of its files when getting a single record */
export class ResultService extends TableService<Result> {
  constructor(
    db: Knex,
    private readonly resultTypes: ResultTypes
  ) {
    super(db, 'results', ['path'])
  }

  override async get(id: string, params: Params = {}): Promise<Result> {
    const record = (await super.get(id, params)) as Result
    const { datasetId, resultType, files } = record
    const rows: { id: string; path: string }[] = await this.db_('files')
      .whereIn('id', Object.values(files))
      .select('id', 'path')
    const paths = new Map(rows.map(({ id, path }) => [id, path]))
    const located = await Promise.all(
      Object.entries(files).map(async ([name, fileId]) => {
        const { folder, path } = await this.locate(
          datasetId,
          paths.get(fileId)!
        )
        return [name, join(folder, path)]
      })
    )
    const contents = await this.resultTypes
      .get(resultType)!
      .read(Object.fromEntries(located))
    return { ...record, contents }
  }
}
