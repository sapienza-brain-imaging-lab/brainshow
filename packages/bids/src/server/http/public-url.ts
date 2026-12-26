/** Folders that the server needs for itself */
export const reserved = ['api', 'auth', 'assets']

export const isLoopback = (url: URL) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

export function checkUrl(name: string, value: string) {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && isLoopback(url))
  )
    throw new Error(`${name} must use https`)
  return url
}

/**
 * Splits the address of the server into its origin and the folder that contains
 * it, which is empty or like "/folder"
 */
export function parsePublicUrl(value: string) {
  const { origin, protocol, pathname } = checkUrl('The public URL', value)
  const basePath = pathname.replace(/\/+$/, '')
  // The requests could not be told apart from those of the server itself
  if (reserved.includes(basePath.split('/')[1] ?? ''))
    throw new Error(`The public URL cannot be in the folder ${basePath}`)
  return { origin, basePath, secure: protocol === 'https:' }
}

/** Reverse proxies may or may not remove the folder from the requests */
export function removeBasePath(pathname: string, basePath: string) {
  if (pathname === basePath) return '/'
  return pathname.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length)
    : pathname
}
