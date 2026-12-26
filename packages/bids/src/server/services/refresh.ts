import type { Params } from 'feathers'
import { BadRequest } from 'feathers/errors'
import type { DatasetManager } from '../datasets/manager'
import type { DatasetService } from './datasets'
import type { AccessParams } from './table'

/** Looks for changes in a dataset, on request of anybody who can see it */
export class RefreshService {
  constructor(
    private readonly manager: DatasetManager,
    private readonly datasets: DatasetService
  ) {}

  async create(data?: { id?: unknown }, params: Params & AccessParams = {}) {
    const id = data?.id
    if (typeof id !== 'string')
      throw new BadRequest('Please specify the ID of the dataset')
    // Throws NotFound if it is not visible
    await this.datasets.get(id, { access: params.access } as Params)
    await this.manager.refresh(id)
    return { id }
  }
}
