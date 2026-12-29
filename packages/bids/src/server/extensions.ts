import type { Application, Params } from 'feathers'
import { NotFound } from 'feathers/errors'
import type { Knex } from 'knex'
import type { File } from '../shared'
import { fromRow } from './database'
import type { DatasetService } from './services/datasets'
import type { AccessParams } from './services/table'

/** A dataset that can be seen entirely by whoever sent a request */
export type ExtendedDataset = {
  id: string
  name: string
  /** Not to be told to clients */
  folder: string
  /** Whether whoever sent the request can change it */
  canEdit: boolean
}

export type ExtensionServer = {
  /**
   * The dataset with an ID, given the params that Feathers passes to the methods of
   * the services. Throws NotFound if it does not exist, or cannot be seen entirely
   */
  getDataset(id: string, params: Params): Promise<ExtendedDataset>
  /**
   * The indexed files of a dataset with a given extension, such as "tsv" or
   * "surf.gii". Throws the same errors as getDataset()
   */
  findFiles(
    datasetId: string,
    extension: string,
    params: Params
  ): Promise<File[]>
}

/** Adds other services to the server, which share its users and permissions */
export type Extension = {
  /** Its services are in /api/<name> */
  name: string
  /**
   * Feathers services by name. Clients can call "find", "get", "create" and "remove":
   * each method must check the permissions, with getDataset()
   */
  services: Record<string, object>
}

export type CreateExtension = (
  server: ExtensionServer
) => Extension | Promise<Extension>

const methods = ['find', 'get', 'create', 'remove']

export async function addExtensions(
  app: Application,
  db: Knex,
  datasets: DatasetService,
  create: CreateExtension[]
) {
  const getDataset = async (id: string, params: Params & AccessParams) => {
    const { access, canManage } = params
    const { name, canEdit = false } = await datasets.get(id, {
      access,
      canManage
    } as Params)
    // Not if only some of its subjects can be seen
    if (typeof access === 'object' && !access.datasetIds.includes(id))
      throw new NotFound(`No dataset found for id '${id}'`)
    const { rootFolder } = await db('datasets').where({ id }).first()
    return { id, name, folder: rootFolder, canEdit }
  }
  const findFiles = async (
    datasetId: string,
    extension: string,
    params: Params
  ) => {
    await getDataset(datasetId, params)
    const rows = await db('files')
      .where({ datasetId, extension })
      .orderBy('path')
    return rows.map((row) => fromRow<File>('files', row))
  }
  const names: string[] = []
  for (const extension of create) {
    const { name, services } = await extension({ getDataset, findFiles })
    if (!/^[\w-]+$/.test(name) || ['bids', 'events', ...names].includes(name))
      throw new Error(`Invalid name of the extension: ${name}`)
    names.push(name)
    for (const [path, service] of Object.entries(services))
      app.use(
        `${name}/${path}`,
        service as any,
        {
          methods: methods.filter((method) => method in service)
        } as any
      )
  }
  return names
}
