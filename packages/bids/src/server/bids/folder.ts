import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import ignore, { type Ignore } from 'ignore'
import type { BidsDerivative, File } from '../../shared'
import { logger } from '../logger'
import { readJson } from '../readers'
import { buildIndex, type DatasetIndex } from './indexer'
import type { ResultTypes } from './results'

const defaultIgnores = [
  '.*',
  '!*.icloud',
  'sourcedata/',
  'code/*',
  'stimuli/',
  'log/'
]

/** The files in "code" are only read if their extension is one of those given */
export async function readIgnore(
  rootFolder: string,
  codeFiles: string[]
): Promise<Ignore> {
  const rules = ignore()
    .add(defaultIgnores)
    .add(codeFiles.map((extension) => `!code/*.${extension}`))
  try {
    rules.add(await readFile(join(rootFolder, '.bidsignore'), 'utf8'))
  } catch {}
  return rules
}

/** For a path relative to the root folder */
export const isIgnored = (rules: Ignore, path: string) =>
  path !== '.bidsignore' && rules.ignores(path)

/**
 * Derivatives that are in other folders, by name. Their files are seen as if
 * they were in "derivatives/<name>", even if the dataset has its own derivative
 * with the same name.
 */
export type Links = ReadonlyMap<string, string>

/** Lists all non-ignored files, as paths relative to the root folder */
async function listFiles(
  rootFolder: string,
  rules: Ignore,
  links: Links,
  /** Folders of the root that are replaced by the links */
  hidden: ReadonlySet<string>
) {
  const files: string[] = []
  const linked = new Map(
    [...links].map(([name, folder]) => [`derivatives/${name}`, folder])
  )
  /** Where the folder really is, and its path in the dataset */
  const visit = async (
    folder: string,
    folderPath: string,
    isHidden: (path: string) => boolean
  ) => {
    const entries = await readdir(folder, { withFileTypes: true }).catch(
      (error) => {
        // An unreadable root must not be mistaken for an empty dataset
        if (folderPath === '') throw error
        // A folder may disappear while we are reading its parent
        if (error.code === 'ENOENT') return []
        throw error
      }
    )
    for (const entry of entries) {
      const path =
        folderPath === '' ? entry.name : `${folderPath}/${entry.name}`
      if (entry.isDirectory()) {
        if (!rules.ignores(`${path}/`) && !isHidden(path))
          await visit(join(folder, entry.name), path, isHidden)
      } else if (entry.isFile() && !rules.ignores(path) && !isHidden(path))
        files.push(path)
    }
  }
  await visit(rootFolder, '', (path) => hidden.has(path))
  for (const [path, folder] of linked) await visit(folder, path, () => false)
  return files.sort()
}

/** Returns undefined if the description is missing or malformed */
export async function readDescription(folder: string) {
  const path = join(folder, 'dataset_description.json')
  const contents = await readJson(path).catch(() => undefined)
  const { Name, BIDSVersion, DatasetType, ...description } = contents ?? {}
  if (typeof Name !== 'string' || typeof BIDSVersion !== 'string') {
    logger.warn(`Missing or malformed ${path}`)
    return
  }
  const derivative: BidsDerivative = {
    name: Name,
    version: BIDSVersion,
    description
  }
  return { raw: DatasetType !== 'derivative', derivative }
}

/** Throws an error if the folder does not contain a raw dataset */
export async function checkRawDataset(folder: string) {
  const root = await readDescription(folder)
  if (!root)
    throw new Error(
      `${folder} is not a BIDS dataset: dataset_description.json is missing or malformed`
    )
  if (!root.raw)
    throw new Error(`${folder} is a derivative: please specify the raw dataset`)
}

/** What extensions know about the files of a dataset */
export type Recognizers = {
  resultTypes: ResultTypes
  /** Extensions of the files in "code" that they need */
  codeFiles: string[]
  /** The project that created a derivative, if any */
  getProject(derivative: string, files: File[]): string | undefined
}

export type DatasetContents = DatasetIndex & {
  /** Folders inside "derivatives" */
  derivatives: string[]
  /** By folder, or "raw"; those that are missing or malformed are omitted */
  descriptions: Record<string, BidsDerivative>
  /** Where the derivatives that are not in the dataset have been found */
  links: Record<string, string>
}

/** Everything that is known about a dataset, from the names of its files */
export async function readDataset(
  id: string,
  rootFolder: string,
  rules: Ignore,
  links: Links,
  { resultTypes, getProject }: Recognizers
): Promise<DatasetContents> {
  /** Without those whose description is malformed, for instance */
  const available = new Map<string, string>()
  const linked = new Set<string>()
  for (const [name, folder] of links) {
    // Also if it is not available, its files are not those of the root
    linked.add(`derivatives/${name}`)
    if (await readDescription(folder)) available.set(name, folder)
  }
  const paths = await listFiles(rootFolder, rules, available, linked)
  const index = buildIndex(id, paths, resultTypes)
  const folders = new Set([
    ...available.keys(),
    ...index.files.map((file) => file.derivative)
  ])
  // Including those without any file that we can recognize
  for (const path of paths) {
    const folder = /^derivatives\/([^/]+)\/dataset_description\.json$/.exec(
      path
    )
    if (folder) folders.add(folder[1]!)
  }
  folders.delete('raw')
  const derivatives = [...folders].sort()

  const descriptions: Record<string, BidsDerivative> = {}
  for (const name of ['raw', ...derivatives]) {
    const folder = name === 'raw' ? '' : join('derivatives', name)
    const link = available.get(name)
    const description = await readDescription(link ?? join(rootFolder, folder))
    if (!description) continue
    const project = name === 'raw' ? undefined : getProject(name, index.files)
    descriptions[name] = {
      ...description.derivative,
      ...(project && { project }),
      ...(link && { linked: true as const })
    }
  }
  return {
    ...index,
    derivatives,
    descriptions,
    links: Object.fromEntries(available)
  }
}
