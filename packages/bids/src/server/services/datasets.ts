import type { Params } from 'feathers'
import type { Knex } from 'knex'
import type { Dataset } from '../../shared'
import type { AccessControl } from '../access/control'
import { selectRecords } from '../access/records'
import { fromRow } from '../database'
import { type AccessParams, TableService } from './table'

type StoredDataset = Dataset & {
  rootFolder: string
  links: Record<string, string>
}

export class DatasetService extends TableService<Dataset> {
  constructor(
    db: Knex,
    private readonly control: AccessControl,
    private readonly readOnly: boolean
  ) {
    super(db, 'datasets', ['name'])
  }

  protected override present(rows: object[]) {
    return Promise.all(
      rows.map(async (row) => {
        const { derivative: _, ...dataset } = await this.describe(row)
        return dataset
      })
    )
  }

  override async get(
    id: string,
    params: Params & AccessParams = {}
  ): Promise<Dataset> {
    const dataset = await this.describe(await this.read(id, params))
    const { access, canManage } = params
    const canEdit =
      !this.readOnly &&
      (canManage ||
        (typeof access === 'object' && access.editableIds.includes(id)))
    const groups = await this.findGroups(id, params)
    return { ...dataset, groups, ...(canEdit && { canEdit }) }
  }

  private async findGroups(datasetId: string, { access }: AccessParams) {
    const scans =
      access && access !== 'everything'
        ? selectRecords(this.db_, 'scans', access).as('scans')
        : 'scans'
    const rows: { group: string }[] = await this.db_
      .from(scans)
      .where({ datasetId })
      .whereNotNull('group')
      .distinct('group')
    return rows.map(({ group }) => group).sort((a, b) => a.localeCompare(b))
  }

  private async describe(row: object): Promise<Dataset> {
    const {
      rootFolder,
      links: _,
      ...dataset
    } = fromRow<StoredDataset>('datasets', row)
    const { policy } = await this.control.getRules(rootFolder)
    const derivatives = Object.keys(dataset.derivative ?? {})
    return {
      ...dataset,
      derivatives: derivatives.filter((name) => name !== 'raw'),
      ...(policy && { access: policy.kind }),
      ...(policy?.unlisted && { unlisted: true })
    }
  }
}
