import type { NumberArray } from '#/core'

/** How the values of a type are written: only those that images can have */
const writers: Record<
  number,
  { size: number; key: keyof DataView & `set${string}`; isFloat?: boolean }
> = {
  2: { size: 1, key: 'setUint8' },
  4: { size: 2, key: 'setInt16' },
  8: { size: 4, key: 'setInt32' },
  16: { size: 4, key: 'setFloat32', isFloat: true },
  64: { size: 8, key: 'setFloat64', isFloat: true },
  256: { size: 1, key: 'setInt8' },
  512: { size: 2, key: 'setUint16' },
  768: { size: 4, key: 'setUint32' }
}

type Bytes = Uint8Array<ArrayBuffer>

const pipe = async (bytes: Bytes, stream: GenericTransformStream) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(stream)
    ).arrayBuffer()
  )

export const compress = (bytes: Bytes) =>
  pipe(bytes, new CompressionStream('gzip'))

export const decompress = async (bytes: Bytes) =>
  bytes[0] === 0x1f && bytes[1] === 0x8b
    ? pipe(bytes, new DecompressionStream('gzip'))
    : bytes

/**
 * Hides some values of a NIfTI file, of either version, and keeps all the rest as
 * it is. As in SPM, they become NaN or, if the values are integers, zero.
 */
export function hideValues(
  bytes: Bytes,
  count: number,
  isHidden: (index: number) => boolean
) {
  const view = new DataView(bytes.buffer)
  const isLittle = [348, 540].includes(view.getInt32(0, true))
  const headerSize = view.getInt32(0, isLittle)
  if (headerSize !== 348 && headerSize !== 540)
    throw new Error('Invalid NIfTI file')
  const isFirst = headerSize === 348
  const writer = writers[view.getInt16(isFirst ? 70 : 12, isLittle)]
  if (!writer) throw new Error('Unsupported type of data')
  const start = isFirst
    ? view.getFloat32(108, isLittle)
    : Number(view.getBigInt64(168, isLittle))
  const [slope, inter] = isFirst
    ? [view.getFloat32(112, isLittle), view.getFloat32(116, isLittle)]
    : [view.getFloat64(176, isLittle), view.getFloat64(184, isLittle)]
  const zero = slope && inter ? Math.round(-inter / slope) : 0
  const { size, key, isFloat } = writer
  if (start + count * size > bytes.length)
    throw new Error('Incomplete NIfTI file')
  const write = view[key] as (
    offset: number,
    value: number,
    isLittle: boolean
  ) => void
  for (let i = 0; i < count; i++)
    if (isHidden(i))
      write.call(view, start + i * size, isFloat ? Number.NaN : zero, isLittle)
}

type Values = Uint8Array | Float32Array

const getType = (values: Values) =>
  values instanceof Uint8Array ? { code: 2, bits: 8 } : { code: 16, bits: 32 }

function append(header: Uint8Array, values: Values): Bytes {
  const bytes = new Uint8Array(header.length + values.byteLength)
  bytes.set(header)
  const data = new Uint8Array(
    values.buffer,
    values.byteOffset,
    values.byteLength
  )
  bytes.set(data, header.length)
  return bytes
}

/** A volume, as a NIfTI-1 file */
export function encodeVolume(
  { dims, pixdims, affine }: VolumeGrid,
  values: Values,
  isStandard: boolean
) {
  const header = new Uint8Array(352)
  const view = new DataView(header.buffer)
  const { code, bits } = getType(values)
  view.setInt32(0, 348, true)
  for (const [i, size] of [3, ...dims, 1, 1, 1, 1].entries())
    view.setInt16(40 + 2 * i, size, true)
  view.setInt16(70, code, true)
  view.setInt16(72, bits, true)
  for (const [i, size] of [1, ...pixdims].entries())
    view.setFloat32(76 + 4 * i, size, true)
  view.setFloat32(108, header.length, true)
  view.setFloat32(112, 1, true)
  // Millimeters
  view.setUint8(123, 2)
  // Of MNI, or aligned to something else
  view.setInt16(254, isStandard ? 4 : 2, true)
  for (const [i, value] of affine.slice(0, 12).entries())
    view.setFloat32(280 + 4 * i, value, true)
  header.set(new TextEncoder().encode('n+1'), 344)
  return append(header, values)
}

type VolumeGrid = {
  dims: NumberArray<3>
  pixdims: NumberArray<3>
  affine: NumberArray<16>
}

/** Some vertices of a surface, or some voxels, with their name in CIFTI files */
export type EncodedModel = {
  structure: string
  indices: readonly number[]
  /** Missing for voxels */
  numVertices?: number
}

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function describe(
  models: EncodedModel[],
  name: string,
  volume: VolumeGrid | undefined
) {
  let offset = 0
  const elements = models.map(({ structure, indices, numVertices }) => {
    const isSurface = numVertices !== undefined
    const start = offset
    offset += indices.length
    const attributes = `IndexOffset="${start}" IndexCount="${indices.length}" BrainStructure="${structure}"`
    if (isSurface)
      return `<BrainModel ${attributes} ModelType="CIFTI_MODEL_TYPE_SURFACE" SurfaceNumberOfVertices="${numVertices}"><VertexIndices>${indices.join(' ')}</VertexIndices></BrainModel>`
    const [nx, ny] = volume!.dims
    const voxels = indices.map(
      (i) => `${i % nx} ${Math.floor(i / nx) % ny} ${Math.floor(i / (nx * ny))}`
    )
    return `<BrainModel ${attributes} ModelType="CIFTI_MODEL_TYPE_VOXELS"><VoxelIndicesIJK>${voxels.join('\n')}</VoxelIndicesIJK></BrainModel>`
  })
  const hasVoxels = models.some(({ numVertices }) => numVertices === undefined)
  const grid =
    hasVoxels && volume
      ? `<Volume VolumeDimensions="${volume.dims.join(',')}"><TransformationMatrixVoxelIndicesIJKtoXYZ MeterExponent="-3">${volume.affine.join(' ')}</TransformationMatrixVoxelIndicesIJKtoXYZ></Volume>`
      : ''
  return [
    '<?xml version="1.0" encoding="UTF-8"?>\n<CIFTI Version="2"><Matrix>',
    '<MatrixIndicesMap AppliesToMatrixDimension="0" IndicesMapToDataType="CIFTI_INDEX_TYPE_SCALARS">',
    `<NamedMap><MapName>${escapeText(name)}</MapName></NamedMap></MatrixIndicesMap>`,
    '<MatrixIndicesMap AppliesToMatrixDimension="1" IndicesMapToDataType="CIFTI_INDEX_TYPE_BRAIN_MODELS">',
    ...[grid, ...elements],
    '</MatrixIndicesMap></Matrix></CIFTI>'
  ].join('')
}

/** One map as a CIFTI-2 file (dscalar), with the values of all its models */
export function encodeScalars(
  models: EncodedModel[],
  values: Values,
  name: string,
  volume: VolumeGrid | undefined
) {
  const text = new TextEncoder().encode(describe(models, name, volume))
  const size = Math.ceil((text.length + 8) / 16) * 16
  const header = new Uint8Array(544 + size)
  const view = new DataView(header.buffer)
  const { code, bits } = getType(values)
  view.setInt32(0, 540, true)
  header.set([0x6e, 0x2b, 0x32, 0, 0x0d, 0x0a, 0x1a, 0x0a], 4)
  view.setInt16(12, code, true)
  view.setInt16(14, bits, true)
  for (const [i, length] of [6, 1, 1, 1, 1, 1, values.length, 1].entries())
    view.setBigInt64(16 + 8 * i, BigInt(length), true)
  for (let i = 0; i < 8; i++) view.setFloat64(104 + 8 * i, 1, true)
  view.setBigInt64(168, BigInt(header.length), true)
  view.setFloat64(176, 1, true)
  view.setInt32(504, 3006, true)
  header.set(new TextEncoder().encode('ConnDenseScalar'), 508)
  // An extension follows the header, with the code of CIFTI
  header[540] = 1
  view.setInt32(544, size, true)
  view.setInt32(548, 32, true)
  header.set(text, 552)
  return append(header, values)
}
