export { NotAuthenticated } from 'feathers/errors'
export type {
  AccessPlugin,
  AccessPolicy,
  CreatePlugin,
  Grant,
  Identity,
  Login,
  RequestHeaders,
  User,
  VisibleSubject
} from './access/types'
export { type CliOptions, runCli } from './cli'
export { readEnv, requireEnv } from './env'
export { logger } from './logger'
export {
  ACCESS_USERS_FILE,
  type UsersOptions,
  usersPlugin
} from './plugins/users'
export type { OidcOptions } from './plugins/users/oidc'
export { readRows } from './readers'
export { type ServerOptions, startServer } from './start'
