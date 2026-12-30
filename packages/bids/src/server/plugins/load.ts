import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CreatePlugin } from '../access/types'
import type { CreateExtension } from '../extensions'
import { readUsersOptions, usersPlugin } from './users'

/** "users", or the path of a module whose default export creates the plugin */
export async function loadPlugin(name: string): Promise<CreatePlugin> {
  if (name === 'users') return usersPlugin(readUsersOptions())
  if (!/[./\\]/.test(name))
    throw new Error(
      `Unknown plugin: ${name}. It can be "users", or the path of a file`
    )
  return loadFunction(name, 'a plugin')
}

/** The path of a module whose default export creates the extension */
export const loadExtension = (path: string): Promise<CreateExtension> =>
  loadFunction(path, 'an extension')

async function loadFunction(path: string, kind: string) {
  const module = await import(pathToFileURL(resolve(path)).href)
  if (typeof module.default !== 'function')
    throw new Error(`${path} is not ${kind}: it has no default function`)
  return module.default
}
