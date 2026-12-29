import {
  type BidsEntity,
  bidsEntityMap,
  everybody,
  getScansToShow,
  isOnSurface,
  openScanImage,
  openScanMesh,
  type Result,
  type Scan
} from '@brainshow/bids/client'
import {
  type BrainImage,
  type BrainMesh,
  type BrainshowClient,
  type Catalog,
  type CatalogImage,
  getImageId,
  getSurfaceTypes,
  type ImageSource,
  isFiducial
} from '@brainshow/data'
import { defaultSpmThreshold, isStatistic } from '@brainshow/spm'

/** What is shown together: missing if there are no volumes, or no surfaces */
type Places = { space?: string; topology?: string }

/**
 * The images of "group-all", e.g. atlases, can be shown with those of anybody, but
 * for its functional maps
 */
const getOther = ({ group }: { group?: string }, owner: string) => {
  const all = `group-${everybody}`
  return group === everybody && owner !== all ? all : undefined
}

/** Those of whom is shown come first, e.g. of "sub-01" */
const sortByOwner = (scans: Scan[], owner: string) => [
  ...scans.filter((scan) => !getOther(scan, owner)),
  ...scans.filter((scan) => getOther(scan, owner))
]

const isSurface = ({ dataType }: Scan) => dataType === 'surface'

/** Those in two files, one for each hemisphere, are a single image */
const getImages = (scans: Scan[]) =>
  scans
    .filter((scan) => !isSurface(scan))
    .filter((scan) => !scan.otherHemisphereId || scan.hemisphere !== 'R')
    .map((scan) =>
      scan.otherHemisphereId ? { ...scan, hemisphere: undefined } : scan
    )

export const isFunctionalMap = ({ layer }: Scan) => layer === 'overlay'

const getShownImages = (
  scans: Scan[],
  owner: string,
  { space, topology }: Places
) =>
  sortByOwner(getImages(scans), owner)
    .filter((scan) => !(isFunctionalMap(scan) && getOther(scan, owner)))
    .filter((scan) =>
      isOnSurface(scan)
        ? scan.topology === topology
        : scan.coordinateSpace === space
    )

const isBackground = ({ layer = 'background' }: Scan) => layer === 'background'

/** The entities that tell what an image is, without their keys */
const namingEntities: BidsEntity[] = [
  'segmentation',
  'label',
  'description',
  'condition',
  'contrast',
  'statisticalTest'
]

/** Names are short: the rest is only added if it makes a difference */
export function getNames(scans: Scan[]) {
  const withType = new Set(scans.map(({ suffix }) => suffix)).size > 1
  const short = scans.map((scan) => {
    const names = namingEntities.flatMap((entity) =>
      scan[entity] === undefined ? [] : String(scan[entity])
    )
    if (withType || names.length === 0) names.push(scan.suffix)
    return names.join(' ')
  })
  const names = scans.map((scan, i) => {
    const others = scans.filter((_, j) => short[j] === short[i])
    const differences = Object.entries(bidsEntityMap)
      .filter(
        ([, entity]) =>
          scan[entity] !== undefined &&
          others.some((other) => other[entity] !== scan[entity])
      )
      .map(([key, entity]) => `${key}-${scan[entity]}`)
    return [short[i], ...differences].join(' ')
  })
  // Two versions of an atlas can only have different formats
  return names.map((name, i) => {
    const isUnique = names.filter((other) => other === name).length === 1
    const geometry = isOnSurface(scans[i]!) ? 'surface' : 'volume'
    return isUnique ? name : `${name} (${geometry})`
  })
}

/** Menus do not mix backgrounds of slices, those of surfaces, and maps */
const getMenuKey = (scan: Scan, owner: string) =>
  [
    scan.derivative,
    getOther(scan, owner),
    isBackground(scan) && (isOnSurface(scan) ? 'surface' : 'volume')
  ].join()

/**
 * The surfaces of the same person in the same space: that of the volumes, if
 * possible, even if they are of others. The types that are missing, e.g. flat
 * ones, are taken from the others, as the vertices are the same.
 */
function chooseMeshes(meshes: BrainMesh[], owner: string, space?: string) {
  const getSet = ({ file }: BrainMesh) =>
    `${getOther(file.properties, owner)} ${file.space}`
  const withFiducial = new Set(meshes.filter(isFiducial).map(getSet))
  const score = (mesh: BrainMesh) =>
    (withFiducial.has(getSet(mesh)) ? 4 : 0) +
    (mesh.file.space === space ? 2 : 0) +
    (getOther(mesh.file.properties, owner) ? 0 : 1)
  const sorted = [...meshes].sort((a, b) => score(b) - score(a))
  const chosen: BrainMesh[] = []
  for (const set of new Set(sorted.map(getSet))) {
    const known = getSurfaceTypes(chosen)
    chosen.push(
      ...sorted.filter(
        (mesh) => getSet(mesh) === set && !known.includes(mesh.type!)
      )
    )
  }
  return chosen
}

/** Not all the subjects and the groups have one */
const isDestrieux = ({ file }: BrainImage) =>
  Object.values(file.properties).some((value) => /destrieux/i.test(value))

/** The data of each statistical model, if they are available, by its ID */
function openSources(
  client: BrainshowClient,
  scans: Scan[],
  results: Result[]
) {
  const sources = new Map<string, ImageSource>()
  for (const { id, files, derivative, task, resultType } of results) {
    if (resultType !== 'glm') continue
    const data = files.data && scans.find(({ fileId }) => fileId === files.data)
    if (!data) continue
    sources.set(id, {
      id,
      image: openScanImage(client, data),
      name: ['Signal', derivative, task].filter(Boolean).join(' ')
    })
  }
  return sources
}

/** What can be shown of a subject, or of a group, with the images of "group-all" */
export function createCatalog(
  client: BrainshowClient,
  scans: Scan[],
  owner: string,
  { space, topology }: Places,
  results: Result[] = []
): Catalog {
  const sources = openSources(client, scans, results)
  const images = getShownImages(scans, owner, { space, topology })
  const menus = new Set(images.map((scan) => getMenuKey(scan, owner)))
  // Out of the menus, an image of everybody must not look like that of the owner
  const ownNames = new Set<string>()
  const entries = [...menus].flatMap((menu) => {
    const listed = images.filter((scan) => getMenuKey(scan, owner) === menu)
    const names = getNames(listed)
    return listed.map((scan, i): CatalogImage => {
      const other = getOther(scan, owner)
      const name = names[i]!
      if (!other) ownNames.add(name)
      return {
        image: openScanImage(client, scan),
        name: other && ownNames.has(name) ? `${name} (${other})` : name,
        collection: other ? `${scan.derivative} (${other})` : scan.derivative,
        meshes: getScansToShow(scan)
          .filter(isSurface)
          .map((surface) => openScanMesh(client, surface)),
        source: scan.resultId ? sources.get(scan.resultId) : undefined
      }
    })
  })
  const meshes = topology
    ? sortByOwner(scans.filter(isSurface), owner)
        .filter((scan) => scan.topology === topology)
        .map((scan) => openScanMesh(client, scan))
    : []
  const getOwner = ({ file }: BrainMesh) => getOther(file.properties, owner)
  const fiducials = meshes.filter(isFiducial)
  const ownSpaces = fiducials
    .filter((mesh) => !getOwner(mesh))
    .map(({ file }) => file.space)
  return {
    space,
    topology,
    images: entries,
    meshes: chooseMeshes(meshes, owner, space),
    fiducials: fiducials.filter(
      (mesh) => !getOwner(mesh) || !ownSpaces.includes(mesh.file.space)
    ),
    getOwner,
    isNaming: isDestrieux,
    getThreshold: (map) => (isStatistic(map) ? defaultSpmThreshold : undefined)
  }
}

/**
 * The same catalog, with only some of the images in the menu of the overlays, and of the
 * functional maps in the others: anatomies, regions and atlases are always there
 */
export function filterMaps(
  client: BrainshowClient,
  catalog: Catalog,
  scans: Scan[],
  accepts: (scan: Scan) => boolean
): Catalog {
  const getIds = (scans: Scan[]) =>
    new Set(
      getImages(scans).map((scan) => getImageId(openScanImage(client, scan)))
    )
  const accepted = getIds(scans.filter(accepts))
  const maps = getIds(scans.filter(isFunctionalMap))
  return {
    ...catalog,
    isListed: ({ image }, layer) => {
      const id = getImageId(image)
      return accepted.has(id) || (layer !== 'overlay' && !maps.has(id))
    }
  }
}

/** Anatomical images, which are lighter than time series */
const preferred = ['T1w', 'T2w', 'sulc', 'curv']

/**
 * The IDs of the backgrounds to be shown at first, from the best one: those of
 * whom is shown, if possible
 */
export function getFirstBackgrounds(
  client: BrainshowClient,
  scans: Scan[],
  owner: string,
  places: Places
) {
  const score = (scan: Scan) =>
    (getOther(scan, owner) ? 2 * preferred.length : 0) +
    2 * preferred.indexOf(scan.suffix) +
    // Higher resolutions take much longer
    (scan.resolution === 1 ? 0 : 1)
  return getShownImages(scans, owner, places)
    .filter((scan) => isBackground(scan) && preferred.includes(scan.suffix))
    .sort((a, b) => score(a) - score(b))
    .map((scan) => getImageId(openScanImage(client, scan)))
}

/**
 * The spaces and the topologies of the images: those of others, e.g. "group-all",
 * are only preferred if there are none of whom is shown. Those that can be shown
 * together, thanks to a midthickness surface, come first: otherwise, a click on a
 * surface could not move the slices. This needs a processed image: the raw ones
 * may be elsewhere, or only be placeholders. Then come the standard ones, and
 * those with more maps.
 */
export function getSpaceOptions(scans: Scan[], owner: string) {
  const allImages = getImages(scans)
  const fiducials = scans.filter(
    (scan) => isSurface(scan) && isFiducial({ type: scan.suffix })
  )
  const rank = (
    key: 'coordinateSpace' | 'topology',
    standard: RegExp,
    all: Scan[]
  ) => {
    const own = all.filter((scan) => !getOther(scan, owner))
    const images = own.length > 0 ? own : all
    const linked = new Set(
      fiducials
        .map((fiducial) => fiducial[key])
        .filter((name) =>
          images.some((scan) => scan[key] === name && scan.derivative !== 'raw')
        )
    )
    const maps = images.filter((scan) => !isBackground(scan))
    const score = (name: string) =>
      (linked.has(name) ? 2 * images.length + 2 : 0) +
      (standard.test(name) ? images.length + 1 : 0) +
      maps.filter((scan) => scan[key] === name).length
    const getNames = (images: Scan[]) =>
      images.map((scan) => scan[key]).filter((name) => name !== undefined)
    const names = getNames(images).sort((a, b) => score(b) - score(a))
    return [...new Set([...names, ...getNames(all)])]
  }
  return {
    spaces: rank(
      'coordinateSpace',
      /^MNI/,
      allImages.filter((scan) => !isOnSurface(scan))
    ),
    topologies: rank('topology', /^fsLR/, allImages.filter(isOnSurface))
  }
}
