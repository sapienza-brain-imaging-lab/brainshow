import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { CreatePlugin } from '../access/types'
import { readUsersOptions, usersPlugin } from './users'

/** "users", or the path of a module whose default export creates the plugin */
export async function loadPlugin(name: string): Promise<CreatePlugin> {
  if (name === 'users') return usersPlugin(readUsersOptions())
  if (!/[./\\]/.test(name))
    throw new Error(
      `Unknown plugin: ${name}. It can be "users", or the path of a file`
    )
  const module = await import(pathToFileURL(resolve(name)).href)
  if (typeof module.default !== 'function')
    throw new Error(`${name} is not a plugin: it has no default function`)
  return module.default
}
