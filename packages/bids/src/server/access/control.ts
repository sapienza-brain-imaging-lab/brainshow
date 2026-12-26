import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Knex } from 'knex'
import { makeId } from '../ids'
import { logger } from '../logger'
import type {
  Access,
  AccessPlugin,
  AccessPolicy,
  Grant,
  Identity,
  VisibleSubject
} from './types'

type Rules = {
  /** Missing if there are no plugins, or if nobody can see the dataset */
  policy?: AccessPolicy
  plugin?: AccessPlugin
  /** Why nobody can see the dataset */
  error?: string
  check(identity?: Identity): Grant | undefined
}

export type Identities = Map<AccessPlugin, Identity>

const everybody: Rules = { check: () => ({}) }
const nobody = (error: string): Rules => ({ error, check: () => undefined })

/** Also those of plugins that are not active, but not e.g. backup copies */
const accessFile = /^access_[\w-]+(\.tsv)?$/i

/**
 * Decides which data can be seen. Each root dataset, with its derivatives, must
 * contain exactly one of the files that the plugins know: in any other case nobody
 * can see it. Without plugins, everybody sees the datasets that have none.
 */
export class AccessControl {
  private readonly cache = new Map<string, { version: string; rules: Rules }>()
  private readonly policies: { plugin: AccessPlugin; policy: AccessPolicy }[]

  constructor(
    private readonly db: Knex,
    readonly plugins: AccessPlugin[],
    /** Only for the users of this machine */
    readonly isLocal: boolean
  ) {
    this.policies = plugins.flatMap((plugin) =>
      plugin.policies.map((policy) => ({ plugin, policy }))
    )
    const files = this.policies.map(({ policy }) => policy.file)
    for (const file of files) {
      if (!accessFile.test(file))
        throw new Error(`Invalid name of an access file: ${file}`)
      if (files.indexOf(file) !== files.lastIndexOf(file))
        throw new Error(`Two plugins use the same file: ${file}`)
    }
  }

  /** Whether there are no plugins: everybody has the same permissions */
  get isOpen() {
    return this.plugins.length === 0
  }

  /** Files are checked each time, so that any change has an immediate effect */
  async getRules(rootFolder: string): Promise<Rules> {
    if (this.isOpen && this.isLocal) return everybody
    const others = await this.findOthers(rootFolder)
    const versions = await Promise.all(
      this.policies.map(({ policy }) =>
        getVersion(join(rootFolder, policy.file))
      )
    )
    const version = JSON.stringify([others, versions])
    const cached = this.cache.get(rootFolder)
    if (cached?.version === version) return cached.rules
    const found = this.policies.filter((_, index) => versions[index] !== null)
    const rules =
      typeof others === 'string'
        ? nobody(others)
        : await this.readRules(rootFolder, found, others)
    this.cache.set(rootFolder, { version, rules })
    if (rules.error) logger.warn(`Nobody can see ${rootFolder}: ${rules.error}`)
    return rules
  }

  /** Throws an error if nobody could see the dataset */
  async checkVisible(rootFolder: string) {
    const { error } = await this.getRules(rootFolder)
    if (error) throw new Error(`Nobody could see this dataset: ${error}`)
  }

  /** What can be done by whoever sent a request; subjects are also by plugin */
  async resolve(identities: Identities) {
    const datasets: { id: string; rootFolder: string }[] = await this.db(
      'datasets'
    ).select('id', 'rootFolder')
    const datasetIds: string[] = []
    const editableIds: string[] = []
    const subjects = new Map<AccessPlugin, VisibleSubject[]>()
    await Promise.all(
      datasets.map(async ({ id: datasetId, rootFolder }) => {
        const { plugin, check } = await this.getRules(rootFolder)
        const grant = check(plugin && identities.get(plugin))
        if (!grant) return
        if (grant.subject === undefined) {
          datasetIds.push(datasetId)
          if (grant.canEdit) editableIds.push(datasetId)
          return
        }
        const ids = [grant.subject]
          .flat()
          .map((name) => makeId(datasetId, 'subject', name))
        const visible: VisibleSubject[] = await this.db('subjects')
          .whereIn('id', ids)
          .select('id', 'name', 'datasetId')
        if (plugin && visible.length > 0)
          subjects.set(plugin, [...(subjects.get(plugin) ?? []), ...visible])
      })
    )
    const access: Access =
      this.isOpen && this.isLocal
        ? 'everything'
        : { datasetIds, editableIds, subjects: [...subjects.values()].flat() }
    return { access, subjects }
  }

  /** Access files that no plugin knows, or why they cannot be found */
  private async findOthers(rootFolder: string): Promise<string[] | string> {
    try {
      const known: string[] = this.policies.map(({ policy }) => policy.file)
      return (await readdir(rootFolder)).filter(
        (name) => accessFile.test(name) && !known.includes(name)
      )
    } catch (error) {
      return `cannot read its folder: ${(error as Error).message}`
    }
  }

  private async readRules(
    rootFolder: string,
    found: AccessControl['policies'],
    others: string[]
  ): Promise<Rules> {
    if (others.length > 0)
      return nobody(
        `it contains ${others.join(' and ')}, which needs a plugin that is not active`
      )
    if (this.isOpen) return everybody
    const files = (items: AccessControl['policies']) =>
      items.map(({ policy }) => policy.file)
    const [first] = found
    if (!first)
      return nobody(
        `its folder must contain ${files(this.policies).join(' or ')}`
      )
    if (found.length > 1)
      return nobody(`it contains both ${files(found).join(' and ')}`)
    const { plugin, policy } = first
    try {
      const check = await policy.read(join(rootFolder, policy.file))
      return { plugin, policy, check }
    } catch (error) {
      return nobody(`cannot read ${policy.file}: ${(error as Error).message}`)
    }
  }
}

/** Null only if the file does not exist: other problems must not be ignored */
async function getVersion(path: string) {
  try {
    const { mtimeMs, ctimeMs, size, ino } = await stat(path)
    return [mtimeMs, ctimeMs, size, ino].join()
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException
    return code === 'ENOENT' ? null : `error: ${code}`
  }
}
