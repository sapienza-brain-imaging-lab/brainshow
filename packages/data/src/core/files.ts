export type LoadBrainFileOptions = {
  readonly name?: string
  readonly url: string
  /**
   * For images on surfaces that are divided into two files: that of the right
   * hemisphere, while `url` is the left one
   */
  readonly rightUrl?: string
  readonly additionalUrl?: string
  readonly metadataUrl?: string
  readonly properties?: Metadata
  /**
   * What the coordinates in mm refer to, e.g. "MNI152NLin6Asym", or the name of
   * a subject: any string. Only the coordinates of the same space are comparable.
   */
  readonly space?: string
  /**
   * What the vertices of a surface, or of a map on it, correspond to, e.g.
   * "fsLR-32k", or the name of a subject: any string. Only the vertices of the
   * same topology are comparable.
   */
  readonly topology?: string
}

/** Files with the same key are the same one */
export const getFileKey = ({
  url,
  rightUrl
}: Pick<LoadBrainFileOptions, 'url' | 'rightUrl'>) =>
  rightUrl ? `${url} ${rightUrl}` : url

export type Metadata = Record<string, any>

export interface BrainFileData {
  readonly name: string
  /** Without that of compressed files */
  readonly extension: string
  readonly isCompressed: boolean
  readonly url: string
  readonly rightUrl?: string
  readonly additionalUrl?: string
  readonly metadataUrl?: string
  readonly properties: Metadata
  readonly metadata: Metadata
  /** Empty if it is not known */
  readonly space: string
  readonly topology: string
}

export function getFile(
  options: LoadBrainFileOptions,
  metadata: Metadata
): BrainFileData {
  let name =
    options.name ||
    new URL(options.url, window.location.href).pathname.split('/').slice(-1)[0]!
  const parts = name.split('.')
  const isCompressed = parts[parts.length - 1] === 'gz'
  if (isCompressed) parts.pop()
  name = parts.shift() ?? ''
  if (name.length === 0 || parts.length === 0)
    throw new Error('Invalid file name: no extension')
  const extension = parts.join('.')
  return {
    ...options,
    name,
    extension,
    isCompressed,
    properties: options.properties ?? {},
    metadata,
    space: options.space ?? '',
    topology: options.topology ?? ''
  }
}
