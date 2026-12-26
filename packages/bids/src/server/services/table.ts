import { KnexAdapter, type KnexAdapterParams } from '@feathersjs/knex'
import type { Paginated, Params } from 'feathers'
import { BadRequest, NotFound } from 'feathers/errors'
import type { Knex } from 'knex'
import { selectRecords } from '../access/records'
import type { Access } from '../access/types'
import { fromRow, type TableName, tables } from '../database'

/** Set for all remote calls; the internal ones can read all the records */
export type AccessParams = { access?: Access; canManage?: boolean }

/** A read-only Feathers service on a table of the index */
export class TableService<T extends { id: string }> extends KnexAdapter<T> {
  constructor(
    readonly db_: Knex,
    readonly table: TableName,
    readonly defaultSort: string[]
  ) {
    super({
      Model: db_,
      name: table,
      paginate: { default: 100, max: 1000 }
    })
  }

  /**
   * All queries start from here. The records of the other subjects are removed
   * before applying the conditions of the client, that cannot bring them back.
   */
  override db(params?: KnexAdapterParams & AccessParams) {
    const access = params?.access
    return access && access !== 'everything'
      ? this.db_.from(
          selectRecords(this.db_, this.table, access).as(this.table)
        )
      : super.db(params)
  }

  async find(params: Params & AccessParams = {}): Promise<Paginated<T>> {
    const query = await this.sanitizeQuery(params as KnexAdapterParams)
    this.checkColumns(query)
    const result = await this._find({
      access: params.access,
      query: {
        ...query,
        // Pages would be inconsistent without a well-defined order
        $sort: {
          ...(query.$sort ??
            Object.fromEntries(this.defaultSort.map((key) => [key, 1]))),
          id: 1
        }
      }
    } as KnexAdapterParams)
    const { data, ...page } = result as Paginated<T>
    return { ...page, data: await this.present(data) }
  }

  async get(id: string, params: Params = {}): Promise<T | Response> {
    const [record] = await this.present([await this.read(id, params)])
    return record!
  }

  protected async read(id: string, params: Params) {
    const row = await this.db(params as KnexAdapterParams)
      .where({ id })
      .first()
    if (!row) throw new NotFound(`No record found for id '${id}'`)
    return row
  }

  /** Adds the parent dataset to the records */
  protected async present(rows: object[]): Promise<T[]> {
    const datasets = await this.db_('datasets').select('id', 'name')
    const byId = new Map(datasets.map((dataset) => [dataset.id, dataset]))
    return rows.map((row) => {
      const record = fromRow<T & { datasetId: string }>(this.table, row)
      return { ...record, dataset: byId.get(record.datasetId) }
    })
  }

  protected async rootFolder(id: string): Promise<string> {
    const { rootFolder } = await this.db_('datasets').where({ id }).first()
    return rootFolder
  }

  /**
   * Where a file of a dataset really is: in the folder of the dataset, or in
   * that of a derivative which is elsewhere
   */
  protected async locate(datasetId: string, path: string) {
    const row = await this.db_('datasets').where({ id: datasetId }).first()
    const { rootFolder, links } = fromRow<{
      rootFolder: string
      links: Record<string, string>
    }>('datasets', row)
    const [parent, name = '', ...others] = path.split('/')
    if (parent === 'derivatives' && Object.hasOwn(links, name))
      return { folder: links[name]!, path: others.join('/') }
    return { folder: rootFolder, path }
  }

  private checkColumns(query: Record<string, any>) {
    const check = (column: string) => {
      if (
        !Object.hasOwn(tables[this.table], column) ||
        ['rootFolder', 'links'].includes(column)
      )
        throw new BadRequest(`Invalid query parameter ${column}`)
    }
    for (const [key, value] of Object.entries(query)) {
      if (key === '$or' || key === '$and') {
        if (!Array.isArray(value))
          throw new BadRequest(`${key} must be an array`)
        for (const clause of value) this.checkColumns(clause)
      } else if (key === '$sort') Object.keys(value ?? {}).forEach(check)
      else if (key === '$select')
        throw new BadRequest('$select is not supported')
      else if (!key.startsWith('$')) {
        check(key)
        for (const operator of ['$in', '$nin'])
          if (
            value?.[operator] !== undefined &&
            !Array.isArray(value[operator])
          )
            value[operator] = [value[operator]]
      }
    }
  }

  /**
   * In SQL, NULL is never different from a value. Here instead, like in
   * MongoDB, { space: { $ne: 'MNI' } } includes scans without any space.
   */
  override knexify(
    builder: Knex.QueryBuilder,
    query: Record<string, any> = {},
    parentKey?: string
  ): Knex.QueryBuilder {
    if (!parentKey || !('$ne' in query || '$nin' in query))
      return super.knexify(builder, query, parentKey)
    const { $ne, $nin, ...others } = query
    if ($ne !== undefined)
      builder.where((q) => {
        q.whereNot(parentKey, $ne).orWhereNull(parentKey)
      })
    if ($nin !== undefined)
      builder.where((q) => {
        q.whereNotIn(parentKey, $nin).orWhereNull(parentKey)
      })
    return super.knexify(builder, others, parentKey)
  }
}
