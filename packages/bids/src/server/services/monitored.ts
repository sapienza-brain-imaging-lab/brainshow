import type { MonitoredDataset } from '../../shared'
import type { AccessControl } from '../access/control'
import type { DatasetManager } from '../datasets/manager'

/** Folders of the datasets, which only some users can see and change */
export class MonitoredService {
  constructor(
    private readonly manager: DatasetManager,
    private readonly control: AccessControl
  ) {}

  async find() {
    await this.manager.forgetMissing()
    const datasets = this.manager.list().map((data) => this.describe(data))
    return Promise.all(datasets)
  }

  async create(data?: { path?: unknown; datasetId?: unknown }) {
    return this.describe(await this.manager.add(data?.path, data?.datasetId))
  }

  async remove(id: string) {
    return this.manager.remove(id)
  }

  /** Adds who can see the dataset */
  private async describe(dataset: MonitoredDataset): Promise<MonitoredDataset> {
    const { policy, error } = await this.control.getRules(dataset.path)
    return {
      ...dataset,
      ...(policy && { visibleTo: policy.description }),
      ...(error && { accessError: error })
    }
  }
}
