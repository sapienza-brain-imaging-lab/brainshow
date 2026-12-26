import { join } from 'node:path'
import type { Params } from 'feathers'
import type { Metadata, Scan } from '../../shared'
import { readSidecars } from '../bids'
import { fromRow } from '../database'
import { MetadataService } from './metadata'

export class ScanService extends MetadataService<Scan> {
  override async get(id: string, params: Params = {}): Promise<Scan> {
    const scan = await super.get(id, params)
    const [info, original] = await Promise.all([
      this.readInfo(scan),
      scan.originalId
        ? this.db_('scans').where({ id: scan.originalId })
        : undefined
    ])
    return {
      ...scan,
      info,
      ...(original && { original: (await this.present(original))[0] })
    }
  }

  /** Only the merged contents of the JSON sidecars */
  async getInfo(id: string, params: Params = {}): Promise<Metadata> {
    return this.readInfo(fromRow<Scan>('scans', await this.read(id, params)))
  }

  private async readInfo({ datasetId, sidecarIds }: Scan) {
    const files: { id: string; path: string }[] = await this.db_('files')
      .whereIn('id', sidecarIds)
      .select('id', 'path')
    const paths = new Map(files.map((file) => [file.id, file.path]))
    const locations = await Promise.all(
      sidecarIds
        .filter((id) => paths.has(id))
        .map((id) => this.locate(datasetId, paths.get(id)!))
    )
    return readSidecars(locations.map(({ folder, path }) => join(folder, path)))
  }
}
