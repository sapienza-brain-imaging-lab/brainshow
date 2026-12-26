import type {
  BrainImage,
  BrainMesh,
  BrainshowClient,
  Hemisphere,
  ImageOptions,
  MeshOptions
} from '@brainshow/data'
import { getBidsEntities, getBidsName, type Scan } from '../../shared'
import { getImageOptions } from './appearance'

/**
 * Opens a scan that is an image, together with the file of the other hemisphere,
 * if there is one. The given options prevail over those that depend on the scan,
 * even if they are for another layer.
 */
export function openScanImage(
  client: BrainshowClient,
  scan: Scan,
  options: ImageOptions = {}
): BrainImage {
  return client.openImage({
    ...getScanInfo(scan),
    ...(scan.otherHemisphereId && getBothHemispheres(scan)),
    // As the server merges them, according to the BIDS inheritance principle
    metadataUrl:
      scan.sidecarIds.length > 0 ? `/bids/sidecars/${scan.id}` : undefined,
    ...getImageOptions(scan, options)
  })
}

/** Opens a scan that is a surface */
export function openScanMesh(
  client: BrainshowClient,
  scan: Scan,
  options: MeshOptions = {}
): BrainMesh {
  const info = getScanInfo(scan)
  // As the server does, for those that do not tell it
  const hemisphere: Hemisphere = scan.hemisphere === 'R' ? 'R' : 'L'
  return client.openMesh({ ...info, type: scan.suffix, hemisphere, ...options })
}

/** It is the same image, whichever of the two scans is given */
function getBothHemispheres(scan: Scan) {
  const urls = [scan.fileId, scan.otherHemisphereId].map(
    (id) => `/bids/files/${id}`
  )
  if (scan.hemisphere === 'R') urls.reverse()
  const file = { ...scan, path: undefined, hemisphere: undefined }
  return {
    name: getBidsName(file),
    url: urls[0]!,
    rightUrl: urls[1],
    properties: getBidsEntities(file)
  }
}

function getScanInfo(scan: Scan) {
  return {
    // Also tells whether it is compressed, for those who save it again
    name: scan.path.split('/').pop(),
    url: `/bids/files/${scan.fileId}`,
    additionalUrl: scan.labelsId
      ? `/bids/files/${scan.labelsId}`
      : scan.dataType === 'surface' && scan.fiducialId
        ? `/bids/files/${scan.fiducialId}`
        : undefined,
    properties: getBidsEntities(scan),
    space: scan.coordinateSpace,
    topology: scan.topology
  }
}

/**
 * Scans needed to show another one: surface-based images are drawn on the
 * mid-thickness surfaces
 */
export function getScansToShow(scan?: Scan): Scan[] {
  if (!scan) return []
  if (scan.dataType !== 'image') return [scan]
  const surface = (fileId: string | undefined, hemisphere: string): Scan[] =>
    fileId
      ? [
          {
            ...scan,
            path: `hemi-${hemisphere}_midthickness.surf.gii`,
            suffix: 'midthickness',
            extension: 'surf.gii',
            dataType: 'surface',
            hemisphere,
            fileId,
            layer: undefined,
            labelsId: undefined,
            otherHemisphereId: undefined,
            fiducialId: undefined,
            rightFiducialId: undefined,
            coordinateSpace: scan.fiducialSpace,
            fiducialSpace: undefined
          }
        ]
      : []
  return [
    scan,
    ...surface(
      scan.fiducialId,
      scan.otherHemisphereId ? 'L' : (scan.hemisphere ?? 'L')
    ),
    ...surface(scan.rightFiducialId, 'R')
  ]
}
