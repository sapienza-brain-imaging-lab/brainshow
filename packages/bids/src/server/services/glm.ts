import { join } from 'node:path'
import type { Params } from 'feathers'
import type { GlmResult } from '../../shared'
import { readSidecars } from '../bids'
import { readRows } from '../readers'
import { TableService } from './table'

/** Adds the contents of its files when getting a single record */
export class GlmResultService extends TableService<GlmResult> {
  override async get(id: string, params: Params = {}): Promise<GlmResult> {
    const record = (await super.get(id, params)) as GlmResult
    const { datasetId, infoId, adjustedId, filteredId, eventsId, rowsId } =
      record
    /** Nothing, if the model has no such file */
    const read = async <T>(
      fileId: string | undefined,
      reader: (path: string) => Promise<T>
    ) => {
      if (!fileId) return
      const file = await this.db_('files').where({ id: fileId }).first()
      const { folder, path } = await this.locate(datasetId, file.path)
      return reader(join(folder, path))
    }
    const [design, info, adjusted, filtered, events, rows] = await Promise.all([
      this.locate(datasetId, record.path).then(({ folder, path }) =>
        readRows(join(folder, path))
      ),
      read(infoId, (path) => readSidecars([path])),
      read(adjustedId, readRows),
      read(filteredId, readRows),
      read(eventsId, readRows),
      read(rowsId, readRows)
    ])
    return { ...record, design, info, adjusted, filtered, events, rows }
  }
}
