import type { AuthStatus } from '../../shared'

/** Only the headers used to identify whoever makes a request */
export type RequestHeaders = {
  cookie?: string | null
  authorization?: string | null
}

/** Somebody who logged in, as shown in the pages */
export type User = { id: string; name: string; email?: string }

/**
 * How users can log in: "redirect" if the browser must visit /auth/login, "password"
 * with POST /auth/login, whose JSON content is { user, password }
 */
export type Login = AuthStatus['logins'][number]

/** What a request proves. Only the plugin that returned it knows the rest */
export type Identity = { user?: User; [other: string]: unknown }

/** What can be done with a dataset */
export type Grant = {
  /** Only these subjects can be seen, e.g. "01", rather than everything */
  subject?: string | string[]
  /** Whether the dataset can be changed: for now, only its external derivatives */
  canEdit?: boolean
}

/** A subject that can be seen, when the rest of its dataset cannot */
export type VisibleSubject = { id: string; name: string; datasetId: string }

/** Who can see a dataset, according to a file in its root */
export interface AccessPolicy<I extends Identity = Identity> {
  /** Told to the apps as Dataset.access */
  kind: string
  /** Who can see the dataset, e.g. "Listed users" */
  description: string
  /** Meant for an app of its own: the general ones do not list the dataset */
  unlisted?: boolean
  /**
   * Its name must start with "access_", so that a server without this plugin
   * does not publish the dataset. It is not a BIDS name: it is never served
   */
  file: `access_${string}`
  /**
   * Reads the file, again whenever it changes. Returns a function that tells
   * what somebody can do: undefined for nothing
   */
  read(path: string): Promise<(identity?: I) => Grant | undefined>
}

/**
 * Decides who can see the datasets, and change their list. A server can have
 * several plugins: each one only receives the identities that it returned.
 */
export interface AccessPlugin<I extends Identity = Identity> {
  name: string
  policies: AccessPolicy<I>[]
  /**
   * Who sent a request, or undefined if this cannot be told from what this plugin
   * knows. Throws NotAuthenticated if e.g. a session has expired
   */
  identify?(headers: RequestHeaders): I | undefined
  /** Throws NotAuthenticated if the visible subjects are not as expected */
  verify?(identity: I, subjects: VisibleSubject[]): void
  /**
   * Whether somebody can add and remove datasets. If no plugin has it, all the
   * users of a local server can, and nobody else
   */
  canManage?(identity: I): boolean | Promise<boolean>
  /** Ways to log in; if there are any, it also handles POST /auth/logout */
  getLogins?(): Promise<Login[]>
  /**
   * Handles the requests under /auth that it knows; "home" is the path of the app
   * that sent the request
   */
  handle?(request: Request, home: string): Promise<Response | undefined>
  /**
   * For plugins that use cookies: value of "set-cookie" that makes the browser
   * forget them, when they are no longer valid
   */
  forget?(): string
}

/** Default export of the module of a plugin */
export type CreatePlugin = (server: {
  /** Address of the server seen by the browser; missing if it is only local */
  publicUrl?: string
  /** Folders of the root datasets, after the server has started */
  getFolders(): Promise<string[]>
}) => AccessPlugin<any> | Promise<AccessPlugin<any>>

/** The only records that a request can read */
export type Access =
  | 'everything'
  | {
      /** Datasets that can be read entirely */
      datasetIds: string[]
      /** Those that can also be changed */
      editableIds: string[]
      /** Single subjects of other datasets */
      subjects: VisibleSubject[]
    }
