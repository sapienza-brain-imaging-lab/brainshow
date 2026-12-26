import type { NVImage } from "@niivue/niivue"
import { type X2jOptions, XMLParser } from "fast-xml-parser"
import type { NumberArray } from "../core"
import type { LUT } from "../images"

export type CiftiVolumeBrainModel = {
  type: "VOLUME"
  brainStructure: string
  indexOffset: number
  indexCount: number
  dims: NumberArray<3>
  space: NumberArray<16>
  voxelIndices: number[]
}

export type CiftiSurfaceBrainModel = {
  type: "SURFACE"
  brainStructure: string
  indexOffset: number
  indexCount: number
  numVertices: number
  vertexIndices: number[]
}

export type CiftiBrainModel = CiftiVolumeBrainModel | CiftiSurfaceBrainModel

export type CiftiVolumeParcel = {
  type: "VOLUME"
  name: string
  dims: NumberArray<3>
  space: NumberArray<16>
  voxelIndices: number[]
}

export type CiftiSurfaceParcel = {
  type: "SURFACE"
  name: string
  vertices: {
    brainStructure: string
    numVertices: number
    vertexIndices: number[]
  }[]
}

export type CiftiParcel = CiftiVolumeParcel | CiftiSurfaceParcel

export type CiftiBrainModelDimension = {
  type: "BRAIN_MODELS"
  models: CiftiBrainModel[]
}

export type CiftParcelsDimension = {
  type: "PARCELS"
  parcels: CiftiParcel[]
}

export type CiftiSeriesDimension = {
  type: "SERIES"
  numberOfSeriesPoints: number
  seriesStart: number
  seriesStep: number
  seriesUnit?: string
}

export type CiftiScalarsDimension = {
  type: "SCALARS"
  maps: {
    name: string
    metadata: Record<string, any>
  }[]
}

export type CiftiLabelsDimension = {
  type: "LABELS"
  maps: {
    name: string
    metadata: Record<string, any>
    lut: LUT
  }[]
}

export type CiftiHeader = {
  metadata: Record<string, any>
  dimensions: (
    | CiftiBrainModelDimension
    | CiftParcelsDimension
    | CiftiSeriesDimension
    | CiftiScalarsDimension
    | CiftiLabelsDimension
  )[]
}

type XmlTag<T> = {
  text: T
}

type CiftiMetadataTag = {
  MD?: {
    Name: XmlTag<string>
    Value: XmlTag<any>
  }[]
}

type CiftiVolumeTag = {
  attr: {
    VolumeDimensions: number[]
  }
  TransformationMatrixVoxelIndicesIJKtoXYZ: {
    attr: {
      MeterExponent?: number
    }
    text: NumberArray<16>
  }
}

type CiftiLabelTableTag = {
  Label?: {
    attr: {
      Key: number
      Red: number
      Green: number
      Blue: number
      Alpha: number
    }
    text: string
  }[]
}

type CiftiSurfaceTag = {
  attr: {
    BrainStructure: string
    SurfaceNumberOfVertices: number
  }
}

type CiftiBrainModelTag = {
  attr: {
    IndexOffset: number
    IndexCount: number
    ModelType: string
    BrainStructure: string
    SurfaceNumberOfVertices: number
  }
  VoxelIndicesIJK?: XmlTag<number[]>
  VertexIndices?: XmlTag<number[]>
}

type CiftiParcelTag = {
  attr: {
    Name: string
  }
  Vertices?: {
    attr: {
      BrainStructure: string
    }
    text: number[]
  }[]
  VoxelIndicesIJK?: XmlTag<number[]>
}

type CiftiBrainModelDimensionTag = {
  BrainModel: CiftiBrainModelTag[]
  Volume?: CiftiVolumeTag
}

type CiftiParcelsDimensionTag = {
  Parcel: CiftiParcelTag[]
  Volume?: CiftiVolumeTag
  Surface?: CiftiSurfaceTag[]
}

type CiftiSeriesDimensionTag = {
  attr: {
    NumberOfSeriesPoints: number
    SeriesExponent?: number
    SeriesStart?: number
    SeriesStep?: number
    SeriesUnit?: string
  }
}

type CiftiScalarsDimensionTag = {
  NamedMap: {
    MetaData?: CiftiMetadataTag
    MapName: XmlTag<string>
  }[]
}

type CiftiLabelsDimensionTag = {
  NamedMap: {
    MetaData?: CiftiMetadataTag
    MapName: XmlTag<string>
    LabelTable: CiftiLabelTableTag
  }[]
}

const xmlParserOptions: X2jOptions = {
  ignoreDeclaration: true,
  ignorePiTags: true,
  ignoreAttributes: false,
  attributesGroupName: "attr",
  attributeNamePrefix: "",
  allowBooleanAttributes: true,
  parseAttributeValue: true,
  // A label can be called "50"
  parseTagValue: false,
  alwaysCreateTextNode: true,
  numberParseOptions: {
    leadingZeros: true,
    hex: true,
    eNotation: true,
  },
  processEntities: true,
  removeNSPrefix: true,
  textNodeName: "text",
  trimValues: true,
  tagValueProcessor: (tagName: string, tagValue: string) => {
    if (
      [
        "TransformationMatrixVoxelIndicesIJKtoXYZ",
        "Vertices",
        "VertexIndices",
        "VoxelIndicesIJK",
      ].includes(tagName)
    ) {
      return tagValue.split(/[\s,]+/).map((v) => parseFloat(v))
    }
    return tagValue
  },
  attributeValueProcessor: (attrName: string, attrValue: string) => {
    if (["VolumeDimensions", "AppliesToMatrixDimension"].includes(attrName)) {
      return attrValue.split(",").map((v) => parseInt(v, 10))
    }
    return attrValue
  },
  isArray: (tagName: string) =>
    [
      "MD",
      "MatrixIndicesMap",
      "NamedMap",
      "BrainModel",
      "Label",
      "Surface",
      "Parcel",
      "Vertices",
    ].includes(tagName),
}

const xmlParser = new XMLParser(xmlParserOptions)
const textDecoder = new TextDecoder()

const decodeXml = (buffer: ArrayBuffer) =>
  xmlParser.parse(textDecoder.decode(buffer))

export function isCifti2(image: NVImage) {
  return !!image.hdr?.extensions.find((ext) => ext.ecode === 32)
}

export function decodeCiftiExtension(image: NVImage): CiftiHeader {
  const ciftiExtension = image.hdr?.extensions.find((ext) => ext.ecode === 32)
  if (!ciftiExtension) throw new Error("No CIFTI-2 extension")
  const rootNode = decodeXml(ciftiExtension.edata)
  if (
    rootNode.CIFTI?.attr?.Version !== 2 ||
    !rootNode.CIFTI?.Matrix?.MatrixIndicesMap
  )
    throw new Error("Invalid CIFTI-2 extension")
  const metadata = decodeMetadata(rootNode.CIFTI.Matrix.MetaData)
  const dimensions: [any, any, any] = [null, null, null]
  for (const dimension of rootNode.CIFTI.Matrix.MatrixIndicesMap) {
    const dims = dimension.attr?.AppliesToMatrixDimension as number[]
    const type = dimension.attr?.IndicesMapToDataType
    if (!dims.every((d) => typeof d === "number" && d >= 0 && d < 3))
      throw new Error("Invalid CIFTI-2 dimension")
    const node =
      type === "CIFTI_INDEX_TYPE_BRAIN_MODELS"
        ? decodeBrainModel(dimension)
        : type === "CIFTI_INDEX_TYPE_PARCELS"
          ? decodeParcels(dimension)
          : type === "CIFTI_INDEX_TYPE_SERIES"
            ? decodeTimeSeries(dimension)
            : type === "CIFTI_INDEX_TYPE_SCALARS"
              ? decodeScalars(dimension)
              : type === "CIFTI_INDEX_TYPE_LABELS"
                ? decodeLabels(dimension)
                : (() => {
                    throw new Error("Invalid CIFTI-2 dimension type")
                  })()
    dims.forEach((dim) => {
      dimensions[dim] = node
    })
  }
  return { metadata, dimensions: dimensions.filter((d) => !!d) }
}

function decodeBrainModel(
  node: CiftiBrainModelDimensionTag,
): CiftiBrainModelDimension {
  const volume = decodeVolume(node.Volume)
  return {
    type: "BRAIN_MODELS",
    models: node.BrainModel.map((model) => {
      if (model.attr.ModelType === "CIFTI_MODEL_TYPE_VOXELS" && volume) {
        return {
          type: "VOLUME",
          brainStructure: model.attr.BrainStructure,
          indexOffset: model.attr.IndexOffset,
          indexCount: model.attr.IndexCount,
          ...volume,
          voxelIndices: createVolumeIndices(
            model.VoxelIndicesIJK!.text,
            volume.dims,
          ),
        }
      } else if (model.attr.ModelType === "CIFTI_MODEL_TYPE_SURFACE") {
        return {
          type: "SURFACE",
          brainStructure: model.attr.BrainStructure,
          indexOffset: model.attr.IndexOffset,
          indexCount: model.attr.IndexCount,
          numVertices: model.attr.SurfaceNumberOfVertices,
          vertexIndices: model.VertexIndices!.text,
        }
      } else {
        throw new Error("Invalid CIFTI-2 parcel")
      }
    }),
  }
}

function decodeParcels(node: CiftiParcelsDimensionTag): CiftParcelsDimension {
  const volume = decodeVolume(node.Volume)
  const surfaces = decodeSurfaces(node.Surface)
  return {
    type: "PARCELS",
    parcels: node.Parcel.map((parcel) => {
      if (parcel.Vertices) {
        return {
          type: "SURFACE",
          name: parcel.attr.Name,
          vertices: parcel.Vertices.map((v) => ({
            brainStructure: v.attr.BrainStructure,
            numVertices:
              surfaces.find((s) => s.brainStructure === v.attr.BrainStructure)
                ?.numVertices ?? 0,
            vertexIndices: v.text,
          })),
        }
      } else if (parcel.VoxelIndicesIJK && volume) {
        return {
          type: "VOLUME",
          name: parcel.attr.Name,
          ...volume,
          voxelIndices: createVolumeIndices(
            parcel.VoxelIndicesIJK.text,
            volume.dims,
          ),
        }
      } else {
        throw new Error("Invalid CIFTI-2 parcel")
      }
    }),
  }
}

function decodeTimeSeries(node: CiftiSeriesDimensionTag): CiftiSeriesDimension {
  return {
    type: "SERIES",
    numberOfSeriesPoints: node.attr?.NumberOfSeriesPoints,
    seriesStart:
      (node.attr?.SeriesStart ?? 0) * 10 ** (node.attr?.SeriesExponent ?? 0),
    seriesStep:
      (node.attr?.SeriesStep ?? 1) * 10 ** (node.attr?.SeriesExponent ?? 0),
    seriesUnit: node.attr?.SeriesUnit,
  }
}

function decodeScalars(node: CiftiScalarsDimensionTag): CiftiScalarsDimension {
  return {
    type: "SCALARS",
    maps: node.NamedMap.map((map) => ({
      name: map.MapName.text,
      metadata: decodeMetadata(map.MetaData),
    })),
  }
}

function decodeLabels(node: CiftiLabelsDimensionTag): CiftiLabelsDimension {
  return {
    type: "LABELS",
    maps: node.NamedMap.map((map) => ({
      name: map.MapName.text,
      lut: decodeLabelTable(map.LabelTable),
      metadata: decodeMetadata(map.MetaData),
    })),
  }
}

function decodeMetadata(metadata?: CiftiMetadataTag) {
  const metadataMap: Record<string, any> = {}
  if (metadata?.MD) {
    for (const meta of metadata.MD) {
      metadataMap[meta.Name.text] = meta.Value.text
    }
  }
  return metadataMap
}

function decodeLabelTable(labelTable: CiftiLabelTableTag): LUT {
  const keys = labelTable.Label?.map((node: any) => node.attr.Key) ?? []
  const numLabels = Math.max(0, ...keys) + 1
  const lut = new Uint8ClampedArray(
    Array.from({ length: numLabels * 4 }, () => 0),
  )
  const labels = Array.from({ length: numLabels }, () => "?")
  labelTable.Label?.forEach((label, i) => {
    lut[keys[i] * 4] = label.attr.Red * 255
    lut[keys[i] * 4 + 1] = label.attr.Green * 255
    lut[keys[i] * 4 + 2] = label.attr.Blue * 255
    lut[keys[i] * 4 + 3] = label.attr.Alpha * 255
    labels[keys[i]] = label.text
  })
  return {
    lut,
    min: 0,
    max: labels.length - 1,
    labels,
  }
}

function decodeSurfaces(nodes?: CiftiSurfaceTag[]) {
  return (
    nodes?.map((node) => ({
      brainStructure: node.attr.BrainStructure,
      numVertices: node.attr.SurfaceNumberOfVertices,
    })) ?? []
  )
}

function decodeVolume(node?: CiftiVolumeTag) {
  if (!node) return
  const dims = node?.attr?.VolumeDimensions as NumberArray<3>
  const space = node?.TransformationMatrixVoxelIndicesIJKtoXYZ
  if (
    !Array.isArray(dims) ||
    dims.length !== 3 ||
    !Array.isArray(space?.text) ||
    space.text.length !== 16
  )
    throw new Error("Invalid CIFTI-2 volume")
  const meterExponent = space.attr?.MeterExponent ?? 1
  const volume = space.text.map(
    (v: number) => v * 10 ** (meterExponent + 3),
  ) as NumberArray<16>
  return { dims, space: volume }
}

function createVolumeIndices(ijk: number[], dims: [number, number, number]) {
  return Array.from(
    { length: ijk.length / 3 },
    (_, i) =>
      ijk[i * 3]! +
      ijk[i * 3 + 1]! * dims[0] +
      ijk[i * 3 + 2]! * dims[0] * dims[1],
  )
}
