import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { readEnv } from './env'
import type { CreateExtension } from './extensions'
import { logger } from './logger'
import { loadExtension, loadPlugin } from './plugins/load'
import { askPassword } from './plugins/users/ask'
import { hashPassword } from './plugins/users/password'
import { startServer } from './start'

export type CliOptions = {
  /** Name of the command, shown in the help */
  name?: string
  /** Folder of the default web interface */
  ui?: string
  /** Always active, besides those of --plugin */
  plugins?: string[]
  /** Always active, besides those of --extension */
  extensions?: CreateExtension[]
}

const getHelp = (
  name: string
) => `Usage: ${name} [options] [<dataset folder>...]

Other datasets can be added later, from the web interface.

Options:
  --port <number>     Port (default: 3030)
  --host <address>    Address to listen on (default: 127.0.0.1)
  --socket <file>     Listen on a Unix socket, instead of an address and a port: only
                      the user running the server can connect to it
  --db <file>         Same as BIDS_DATABASE
  --ui <folder>       Web interface (a folder with an index.html). For several
                      ones, repeat --ui <name>=<folder>: each is in /<name>
  --viewer <address>  App that shows the images, such as BrainShow, for the links in
                      the other interfaces. It can be relative to them, e.g.
                      ../brainshow/ (default: no links)
  --plugin <name>     Who can see and change the datasets: "users", or the path of a
                      module. It can be repeated
  --extension <file>  Module that adds other services to the server. It can be repeated
  --read-only         Nobody can add or remove datasets while running
  --hash-password     Ask for a password and show what to write in the lists of users,
                      without starting any server
  --help              Show this message

Environment variables:
  BIDS_DATABASE       SQLite index; ":memory:" to rebuild it at every start
                      (default: a file in ~/.local/share/brainshow-bids for each set
                      of folders). It also keeps the list of the datasets that
                      were added later
  BIDS_PUBLIC_URL     Address of the server, e.g. https://example.org/folder.
                      Without it, the server is only for local connections,
                      e.g. through an SSH tunnel

Without plugins, everybody can see all the datasets, and add or remove them: a
server with BIDS_PUBLIC_URL also needs --read-only.

With the plugin "users", the root of each dataset must contain access_users.tsv, with
the users who can see it after logging in. These have the columns "user" (an e-mail
address, or any name with a password), "credential" ("oidc", or a password in the form
given by --hash-password) and "role" ("read-only" or "read-write"). The following
variables are optional. For "oidc", the provider must accept
<BIDS_PUBLIC_URL>/auth/callback as redirect URI:
  BIDS_OIDC_ISSUER         OpenID Connect provider, e.g. https://accounts.google.com
  BIDS_OIDC_CLIENT_ID      Client ID assigned by the provider
  BIDS_OIDC_CLIENT_SECRET  Client secret assigned by the provider
  BIDS_ADMINS_FILE         File with who can add and remove datasets, with the columns
                           "user" and "credential" (default: nobody)

Each of the other variables X can be replaced by X_FILE, the path of a file with its
value.`

/** "folder", or "name=folder" for each of several interfaces */
export function parseInterfaces(values: string[]) {
  if (values.length === 1 && !/^[\w-]+=/.test(values[0]!))
    return resolve(values[0]!)
  const interfaces: Record<string, string> = {}
  for (const value of values) {
    const [, name, folder] = /^([\w-]+)=(.+)$/.exec(value) ?? []
    if (!name || !folder)
      throw new Error(`Several interfaces need a name: --ui <name>=${value}`)
    if (Object.hasOwn(interfaces, name))
      throw new Error(`Two interfaces have the same name: ${name}`)
    interfaces[name] = resolve(folder)
  }
  return interfaces
}

/** By default, each set of folders has its own file */
function getDatabase(folders: string[], option?: string) {
  const filename = option ?? readEnv('BIDS_DATABASE')
  if (filename) return filename === ':memory:' ? filename : resolve(filename)
  const key = createHash('sha256')
    .update([...folders].sort().join('\0'))
    .digest('hex')
    .slice(0, 16)
  return join(homedir(), '.local/share/brainshow-bids', `${key}.sqlite`)
}

async function main({
  name = 'brainshow-bids',
  ui,
  plugins = [],
  extensions = []
}: CliOptions) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      port: { type: 'string', default: '3030' },
      host: { type: 'string' },
      socket: { type: 'string' },
      db: { type: 'string' },
      ui: { type: 'string', multiple: true },
      viewer: { type: 'string' },
      plugin: { type: 'string', multiple: true },
      extension: { type: 'string', multiple: true },
      'read-only': { type: 'boolean' },
      'hash-password': { type: 'boolean' },
      help: { type: 'boolean' }
    }
  })
  if (values.help) {
    console.log(getHelp(name))
    return
  }
  if (values['hash-password']) {
    console.log(await hashPassword(await askPassword()))
    return
  }
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error(`Invalid port: ${values.port}`)

  const folders = positionals.map((folder) => resolve(folder))
  const server = await startServer({
    folders,
    port,
    host: values.host,
    socket: values.socket && resolve(values.socket),
    readOnly: values['read-only'],
    database: getDatabase(folders, values.db),
    ui: values.ui ? parseInterfaces(values.ui) : ui,
    viewerUrl: values.viewer,
    publicUrl: readEnv('BIDS_PUBLIC_URL'),
    extensions: [
      ...extensions,
      ...(await Promise.all((values.extension ?? []).map(loadExtension)))
    ],
    plugins: await Promise.all(
      [...plugins, ...(values.plugin ?? [])].map(loadPlugin)
    )
  })

  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => {
      server.close().then(() => process.exit(0))
    })
}

/** Starts a server according to the arguments of the command line */
export async function runCli(options: CliOptions = {}) {
  try {
    await main(options)
  } catch (error) {
    logger.error((error as Error).message)
    process.exit(1)
  }
}
