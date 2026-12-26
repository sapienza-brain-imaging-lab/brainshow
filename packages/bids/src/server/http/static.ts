import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { Readable } from 'node:stream'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2'
}

/** A file of a web interface; its pages are told that they are in basePath */
export async function serveStatic(
  folder: string,
  pathname: string,
  basePath: string
) {
  let path: string
  try {
    // normalize() cannot go above the initial slash
    path = normalize(decodeURIComponent(pathname))
  } catch {
    return new Response('Invalid path', { status: 400 })
  }
  if (path.includes('\0')) return new Response('Invalid path', { status: 400 })
  let filename = join(folder, path)
  let info = await stat(filename).catch(() => undefined)
  if (!info?.isFile()) {
    if (extname(path)) return new Response('Not found', { status: 404 })
    // Pages are handled by the client
    filename = join(folder, 'index.html')
    info = await stat(filename)
  }
  if (basePath && extname(filename) === '.html')
    return new Response(setBase(await readFile(filename, 'utf8'), basePath), {
      headers: {
        'content-type': contentTypes['.html']!,
        'cache-control': 'no-cache'
      }
    })
  return new Response(
    Readable.toWeb(createReadStream(filename)) as ReadableStream,
    {
      headers: {
        'content-type':
          contentTypes[extname(filename)] ?? 'application/octet-stream',
        'content-length': String(info.size),
        'cache-control': path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache'
      }
    }
  )
}

/** Tells the page in which folder it is, whatever its own address */
function setBase(html: string, basePath: string) {
  const base = `<base href="${basePath.replaceAll('&', '&amp;')}/" />`
  const existing = /<base\b[^>]*>/i
  return existing.test(html)
    ? html.replace(existing, () => base)
    : html.replace(/<head\b[^>]*>/i, (head) => head + base)
}
