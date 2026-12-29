import { createReadStream } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { Readable } from 'node:stream'
import type { KnexAdapterParams } from '@feathersjs/knex'
import { NotFound } from 'feathers/errors'
import type { HttpParams } from 'feathers/http'
import { type File, getBidsName } from '../../shared'
import { fromRow } from '../database'
import { type AccessParams, TableService } from './table'

export class FileService extends TableService<File> {
  /** Those in "code" are only for the extensions of the server */
  override db(params?: KnexAdapterParams & AccessParams) {
    return super.db(params).whereNot('path', 'like', 'code/%')
  }

  /** Remote calls get the contents of the file, rather than the record */
  override async get(id: string, params: HttpParams<any> = {}) {
    if (!params.request) return super.get(id, params)
    const record = fromRow<File>('files', await this.read(id, params))
    const { folder, path } = await this.locate(record.datasetId, record.path)
    const root = await realpath(folder).catch(() => {
      throw new NotFound('The folder of this file is not available')
    })
    const filename = await realpath(join(root, path)).catch(() => {
      throw new NotFound(`File ${record.path} does not exist any more`)
    })
    if (!filename.startsWith(root + sep))
      throw new NotFound(`File ${record.path} is outside the dataset`)
    return sendFile(filename, getBidsName(record), params.request)
  }
}

async function sendFile(filename: string, name: string, request: Request) {
  const { size, mtimeMs } = await stat(filename)
  // The client always checks that its cached copy is up to date
  const headers: Record<string, string> = {
    etag: `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`,
    'cache-control': 'private, no-cache, no-transform'
  }
  if (filename.endsWith('.gz')) {
    const originalSize = await getOriginalSize(filename, size)
    // To show the progress: the browser only knows the compressed size
    if (originalSize) headers['x-uncompressed-size'] = String(originalSize)
  }
  if (request.headers.get('if-none-match') === headers.etag)
    return new Response(null, { status: 304, headers })
  if (filename.endsWith('.gz')) headers['content-encoding'] = 'gzip'
  return new Response(
    Readable.toWeb(createReadStream(filename)) as ReadableStream,
    {
      headers: {
        ...headers,
        'content-type': 'application/octet-stream',
        'content-length': String(size),
        'content-disposition': `attachment; filename="${name}"`
      }
    }
  )
}

/** The size of a compressed file after its decompression, if it can be known */
async function getOriginalSize(filename: string, size: number) {
  if (size < 18) return
  const file = await open(filename)
  try {
    // At the end of the file, modulo 4 GB
    const { buffer } = await file.read(Buffer.alloc(4), 0, 4, size - 4)
    const originalSize = buffer.readUInt32LE()
    // Compression never adds much: this is only the size of the last part
    return originalSize * 1.01 + 1024 < size ? undefined : originalSize
  } finally {
    await file.close()
  }
}
