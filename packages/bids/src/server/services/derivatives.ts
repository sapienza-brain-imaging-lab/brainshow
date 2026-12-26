import type { Params } from 'feathers'
import { BadRequest, Forbidden } from 'feathers/errors'
import type { DatasetManager } from '../datasets/manager'
import type { DatasetService } from './datasets'
import type { AccessParams } from './table'

/**
 * Adds and removes the derivatives of a dataset that are in other folders: also
 * whoever can edit the dataset can do it, unlike with MonitoredService. Folders are
 * never returned.
 */
export class DerivativeService {
  constructor(
    private readonly manager: DatasetManager,
    private readonly datasets: DatasetService
  ) {}

  async create(
    data?: { datasetId?: unknown; path?: unknown },
    params: Params & AccessParams = {}
  ) {
    const datasetId = await this.check(data?.datasetId, params)
    await this.manager.add(data?.path, datasetId)
    return { datasetId }
  }

  /** The ID is the name of the folder in the dataset */
  async remove(id: string, params: Params & AccessParams = {}) {
    const datasetId = await this.check(params.query?.datasetId, params)
    await this.manager.removeFrom(datasetId, id)
    return { id, datasetId }
  }

  private async check(datasetId: unknown, params: Params & AccessParams) {
    if (typeof datasetId !== 'string')
      throw new BadRequest('Please specify the ID of the dataset')
    // Throws NotFound if it is not visible
    const { access, canManage } = params
    const { canEdit } = await this.datasets.get(datasetId, {
      access,
      canManage
    } as Params)
    if (!canEdit)
      throw new Forbidden(
        'You are not allowed to change the derivatives of this dataset'
      )
    return datasetId
  }
}
