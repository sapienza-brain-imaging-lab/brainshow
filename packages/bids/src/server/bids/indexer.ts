import {
  type BidsEntities,
  type BidsEntity,
  everybody,
  type File,
  getBidsEntities,
  getCoordinateSpace,
  getTopology,
  isOnSurface,
  type Result,
  type Scan,
  type Session,
  type Subject,
  type Task
} from '../../shared'
import { makeId } from '../ids'
import { getLayer } from './layer'
import { type ParsedFile, parsePath } from './parser'
import type { ResultTypes } from './results'

export type DatasetIndex = {
  subjects: Subject[]
  sessions: Session[]
  tasks: Task[]
  files: File[]
  scans: Scan[]
  results: Result[]
}

export type IndexedFile = File & { parent: string; entities: BidsEntities }

/** Computes the whole index of a dataset from the list of its files */
export function buildIndex(
  datasetId: string,
  paths: string[],
  resultTypes: ResultTypes = new Map()
): DatasetIndex {
  const subjects = new Map<string, Subject>()
  const sessions = new Map<string, Session>()
  const tasks = new Map<string, Task>()

  const files = paths
    .map(parsePath)
    .filter((file) => file !== undefined)
    .map((file: ParsedFile): IndexedFile => {
      const { subject, session, task } = file
      const subjectId = subject && makeId(datasetId, 'subject', subject)
      const sessionId =
        subject && session && makeId(datasetId, 'session', subject, session)
      const taskId = task && makeId(datasetId, 'task', task)
      if (subjectId)
        subjects.set(subjectId, { id: subjectId, datasetId, name: subject })
      if (subjectId && sessionId)
        sessions.set(sessionId, {
          id: sessionId,
          datasetId,
          name: session,
          subject,
          subjectId
        })
      if (taskId) tasks.set(taskId, { id: taskId, datasetId, name: task })
      return {
        ...file,
        id: makeId(datasetId, 'file', file.path),
        datasetId,
        subjectId: subjectId || undefined,
        sessionId: sessionId || undefined,
        taskId: taskId || undefined,
        entities: getBidsEntities(file)
      }
    })

  const associate = createAssociator(files)
  const results: Result[] = []
  /** By the ID of the file of an image */
  const resultsOfImages = new Map<
    string,
    Pick<Scan, 'resultType' | 'resultId'>
  >()
  for (const [resultType, { find }] of resultTypes)
    for (const { file, files: parts, images } of find(files)) {
      const id = makeId(file.id, resultType)
      results.push({
        ...toFile(file),
        id,
        resultType,
        files: Object.fromEntries(
          Object.entries(parts).flatMap(([name, part]) =>
            part ? [[name, part.id]] : []
          )
        )
      })
      for (const image of images)
        resultsOfImages.set(image.id, { resultType, resultId: id })
    }
  return {
    subjects: [...subjects.values()],
    sessions: [...sessions.values()],
    tasks: [...tasks.values()],
    files: files.map(toFile),
    scans: files.filter(isScan).map((file) => ({
      ...toFile(file),
      ...associate(file),
      id: scanId(file),
      fileId: file.id,
      ...resultsOfImages.get(file.id),
      layer: file.dataType === 'image' ? getLayer(file) : undefined
    })),
    results
  }
}

function toFile({ parent: _, entities: __, ...file }: IndexedFile): File {
  return file
}

/** The subject or the group of a file */
const getOwner = ({ subject, group }: IndexedFile) =>
  subject ? `sub-${subject}` : `group-${group}`

const isScan = (file: IndexedFile) =>
  file.dataType === 'image' || file.dataType === 'surface'

const scanId = (file: File) => makeId(file.id, 'scan')

type Associations = Pick<
  Scan,
  | 'sidecarIds'
  | 'originalId'
  | 'eventsId'
  | 'confoundsId'
  | 'labelsId'
  | 'otherHemisphereId'
  | 'fiducialId'
  | 'rightFiducialId'
  | 'coordinateSpace'
  | 'topology'
  | 'fiducialSpace'
>

function createAssociator(files: IndexedFile[]) {
  const getNative = createNativeSpaces(files)
  const spaceOf = (file: IndexedFile) =>
    getCoordinateSpace(file, getNative(file))
  const topologyOf = (file: IndexedFile) => getTopology(file, getNative(file))
  const byFolder = Map.groupBy(files, (file) => file.parent)
  const rawScans = Map.groupBy(
    files.filter((file) => file.derivative === 'raw' && isScan(file)),
    (file) => `${file.subjectId}/${file.type}/${file.suffix}`
  )
  const fiducials = Map.groupBy(
    files.filter(
      (file) => file.suffix === 'midthickness' && file.dataType === 'surface'
    ),
    (file) => getOwner(file)
  )

  /**
   * Finds the files that apply to a scan according to the BIDS inheritance
   * principle, at most one per folder, from the most to the least specific
   */
  function findInherited(
    scan: IndexedFile,
    { suffix = scan.suffix, extension = 'json' } = {}
  ) {
    return inheritanceFolders(scan)
      .map((folder) =>
        mostSpecific(
          (byFolder.get(folder) ?? []).filter(
            (file) =>
              file.extension === extension &&
              file.suffix === suffix &&
              appliesTo(file.entities, scan)
          )
        )
      )
      .filter((file) => file !== undefined)
  }

  function findConfounds(scan: IndexedFile) {
    return mostSpecific(
      (byFolder.get(scan.parent) ?? []).filter(
        (file) =>
          file.extension === 'tsv' &&
          file.suffix === 'timeseries' &&
          file.description === 'confounds' &&
          appliesTo({ ...file.entities, description: undefined }, scan)
      )
    )
  }

  function findOriginal(scan: IndexedFile) {
    return mostSpecific(
      (
        rawScans.get(`${scan.subjectId}/${scan.type}/${scan.suffix}`) ?? []
      ).filter((file) => appliesTo(file.entities, scan))
    )
  }

  /** With the same name, except for the hemisphere */
  function findOtherHemisphere(scan: IndexedFile) {
    const { hemisphere, dataType, parent } = scan
    if (!hemisphere || dataType !== 'image') return
    const other = hemisphere === 'L' ? 'R' : 'L'
    const path = scan.path.replace(/hemi-[LR](?=_[^/]*$)/, `hemi-${other}`)
    return (byFolder.get(parent) ?? []).find(
      (file) => file.path === path && file !== scan
    )
  }

  /**
   * The mid-thickness surface on which a surface-based scan can be shown: that
   * of the same subject or group or, if there is none, that of all the subjects.
   * That of another surface must have the same coordinates.
   */
  function findFiducial(scan: IndexedFile, hemisphere: string) {
    const topology = topologyOf(scan)
    const space = spaceOf(scan)
    const findOf = (owner: string) =>
      (fiducials.get(owner) ?? []).filter(
        (file) =>
          topologyOf(file) === topology &&
          (file.hemisphere ?? 'L') === hemisphere &&
          (scan.dataType === 'image' || spaceOf(file) === space) &&
          // Either of them may apply to all the sessions of the subject
          (!file.session || !scan.session || file.session === scan.session)
      )
    const own = findOf(getOwner(scan))
    const candidates = own.length > 0 ? own : findOf(`group-${everybody}`)
    const score = (file: IndexedFile) =>
      (file.session === scan.session ? 4 : 0) +
      // Images are shown on the anatomy of the subject
      (spaceOf(file) === getNative(file) ? 2 : 0) +
      (file.derivative === scan.derivative ? 1 : 0)
    return candidates.sort((a, b) => score(b) - score(a))[0]
  }

  return (scan: IndexedFile): Associations => {
    const isBold = scan.type === 'func' && scan.suffix === 'bold'
    const isSegmentation = scan.suffix === 'dseg' || scan.suffix === 'probseg'
    const needsSurface = isOnSurface(scan) && scan.suffix !== 'midthickness'
    const original = scan.derivative === 'raw' ? undefined : findOriginal(scan)
    const otherHemisphere = findOtherHemisphere(scan)
    // Either in a CIFTI file or in two files
    const hasBoth =
      scan.dataType === 'image' && (!scan.hemisphere || !!otherHemisphere)
    const fiducial = needsSurface
      ? findFiducial(scan, hasBoth ? 'L' : (scan.hemisphere ?? 'L'))
      : undefined
    const rightFiducial =
      needsSurface && hasBoth ? findFiducial(scan, 'R') : undefined
    const anyFiducial = fiducial ?? rightFiducial
    return {
      sidecarIds: findInherited(scan).map((file) => file.id),
      originalId: original && scanId(original),
      eventsId: isBold
        ? findInherited(scan, { suffix: 'events', extension: 'tsv' })[0]?.id
        : undefined,
      confoundsId: isBold ? findConfounds(scan)?.id : undefined,
      labelsId: isSegmentation
        ? findInherited(scan, { extension: 'tsv' })[0]?.id
        : undefined,
      otherHemisphereId: otherHemisphere?.id,
      fiducialId: fiducial?.id,
      rightFiducialId: rightFiducial?.id,
      coordinateSpace: spaceOf(scan),
      topology: topologyOf(scan),
      fiducialSpace: anyFiducial && spaceOf(anyFiducial)
    }
  }
}

const entityKeys = (entities: BidsEntities) =>
  (Object.keys(entities) as BidsEntity[]).filter(
    (key) => entities[key] !== undefined
  )

const appliesTo = (entities: BidsEntities, scan: IndexedFile) =>
  entityKeys(entities).every((key) => entities[key] === scan[key])

const mostSpecific = (files: IndexedFile[]) =>
  files.reduce<IndexedFile | undefined>(
    (best, file) =>
      best &&
      entityKeys(best.entities).length >= entityKeys(file.entities).length
        ? best
        : file,
    undefined
  )

/**
 * Which of some files, all in the same folder, applies to another one: that with the
 * most entities, if all of them are the same
 */
export const findApplicable = (files: IndexedFile[], scan: IndexedFile) =>
  mostSpecific(files.filter(({ entities }) => appliesTo(entities, scan)))

/** Unlike maps and regions, that may not specify their session */
const isAnatomy = ({ type, dataType, suffix }: IndexedFile) =>
  dataType === 'surface' ||
  (dataType === 'image' && type === 'anat' && /^T[12]w$/.test(suffix))

/**
 * Gives the name of the anatomy to which a file refers. The coordinates of two
 * subjects have nothing in common, and neither do those of two datasets, even
 * if they have the same subject. Sessions can share their anatomy, or not.
 */
function createNativeSpaces(files: IndexedFile[]) {
  const sessions = new Map<string | undefined, Set<string | undefined>>()
  for (const file of files) {
    if (file.derivative === 'raw' || !isAnatomy(file)) continue
    const known = sessions.get(file.subjectId) ?? new Set()
    sessions.set(file.subjectId, known.add(file.session))
  }
  const getSession = ({ subjectId, session, derivative }: IndexedFile) => {
    const known = sessions.get(subjectId)
    if (derivative === 'raw' || !known || known.has(session)) return session
    // The only anatomy of the subject, whatever the session of the file
    return known.size === 1 ? [...known][0] : undefined
  }
  return (file: IndexedFile) => {
    const { datasetId } = file
    const session = getSession(file)
    return [
      datasetId,
      getOwner(file),
      ...(session ? [`ses-${session}`] : [])
    ].join('/')
  }
}

/** For derivatives, the search goes on in the corresponding raw folders */
function inheritanceFolders({ parent, derivative }: IndexedFile) {
  const ancestors = (folder: string) => {
    const parts = folder === '' ? [] : folder.split('/')
    return parts.map((_, i) => parts.slice(0, parts.length - i).join('/'))
  }
  if (derivative === 'raw') return [...ancestors(parent), '']
  const root = `derivatives/${derivative}`
  const inner = parent.slice(root.length + 1)
  return [
    ...ancestors(inner).map((folder) => `${root}/${folder}`),
    root,
    ...ancestors(inner),
    ''
  ]
}
