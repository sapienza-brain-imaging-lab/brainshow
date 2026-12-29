export type BidsType =
  | 'dataset'
  | 'subject'
  | 'session'
  | 'anat'
  | 'func'
  | 'dwi'
  | 'perf'
  | 'fmap'
  | 'none'

export type BidsDataType = 'image' | 'surface' | 'table' | 'json' | 'other'

export type BidsEntities = {
  subject?: string
  /** Not in BIDS: folder of a derivative with the results of many subjects */
  group?: string
  session?: string
  sample?: string
  task?: string
  trackingSystem?: string
  acquisition?: string
  nucleus?: string
  volumeOfInterest?: string
  contrastEnhancingAgent?: string
  tracer?: string
  stain?: string
  reconstruction?: string
  phaseEncodingDirection?: string
  run?: number
  correspondingModality?: string
  echo?: number
  flipAngle?: number
  inversionTime?: number
  magnetizationTransfer?: string
  part?: string
  processed?: string
  hemisphere?: string
  space?: string
  split?: number
  recording?: string
  chunk?: number
  segmentation?: string
  resolution?: number
  density?: string
  label?: string
  description?: string
  from?: string
  to?: string
  mode?: string
  condition?: string
  contrast?: string
  statisticalTest?: string
}
export type BidsEntity = keyof BidsEntities

export type BidsFile = BidsEntities & {
  /** "raw", or the name of the folder inside "derivatives" */
  derivative: string
  type: BidsType
  suffix: string
  /** Extension without leading dot and without .gz */
  extension: string
}

export type Metadata = Record<string, any>

export type BidsDerivative = {
  name: string
  version: string
  description?: Metadata
  /** In another folder: only in this case, it can be removed from the dataset */
  linked?: true
}

export type Dataset = {
  id: string
  name: string
  /** Folders inside "derivatives" */
  derivatives: string[]
  /**
   * Who can see it, according to the plugins of the server: e.g. "users" if there is
   * a list. Missing without plugins
   */
  access?: string
  /** Meant for an app of its own: general ones, like bids-explorer, ignore it */
  unlisted?: true
  /** Descriptions by folder, or "raw"; only returned by get() */
  derivative?: Record<string, BidsDerivative>
  /** Groups whose results can be seen; only returned by get() */
  groups?: string[]
  /** Whether the user can change its derivatives; only returned by get() */
  canEdit?: true
}

/** A derivative of a monitored dataset, in its folder or elsewhere */
export type MonitoredDerivative = {
  id: string
  name: string
  path: string
  /** In another folder: only in this case, it can be removed */
  external?: true
  /** Why it is not available */
  error?: string
}

/** A root dataset known to the server, even if it is not available now */
export type MonitoredDataset = {
  id: string
  name: string
  path: string
  derivatives: MonitoredDerivative[]
  /** Given when starting the server: if removed, it comes back at next start */
  configured: boolean
  /** Why the dataset is not available */
  error?: string
  /** Who can see the dataset, if the server has plugins, e.g. "Listed users" */
  visibleTo?: string
  /** Why nobody can see the dataset */
  accessError?: string
}

type InDataset = {
  id: string
  datasetId: string
  /** Not returned by files */
  dataset?: Pick<Dataset, 'id' | 'name'>
}

export type Subject = InDataset & { name: string; metadata?: Metadata }
export type Session = InDataset & {
  name: string
  subject: string
  subjectId: string
  metadata?: Metadata
}
export type Task = InDataset & { name: string; metadata?: Metadata }

export type File = InDataset &
  BidsFile & {
    subjectId?: string
    sessionId?: string
    taskId?: string
    dataType: BidsDataType
    /** Path relative to the dataset folder */
    path: string
  }

/**
 * Where an image is shown: below the others (background), added to them
 * (overlay), or covering them (region, and atlas if it has labels)
 */
export type ScanLayer = 'background' | 'overlay' | 'region' | 'atlas'

export type Scan = File & {
  fileId: string
  /** Given by the name of the file; missing for surfaces */
  layer?: ScanLayer
  originalId?: string
  sidecarIds: string[]
  eventsId?: string
  confoundsId?: string
  labelsId?: string
  /**
   * For images on a surface with a file for each hemisphere: the other file.
   * They are shown together, as if they were a single image.
   */
  otherHemisphereId?: string
  fiducialId?: string
  /** For images with both hemispheres, even in two files: the right one */
  rightFiducialId?: string
  /**
   * What its coordinates in mm refer to: a template, or an identifier of the
   * anatomy of the subject. Missing for maps that are only on a surface.
   */
  coordinateSpace?: string
  /** Only on surfaces: files with the same one have the same vertices */
  topology?: string
  /** The coordinates of the fiducial surfaces of an image */
  fiducialSpace?: string
  /** The statistical model that it comes from, or whose data it has */
  glmResultId?: string
  /** Contents of the *_scans.tsv row; only returned by get() */
  metadata?: Metadata
  /** Merged contents of the JSON sidecars; only returned by get() */
  info?: Metadata
  /** Only returned by get() */
  original?: Scan
}

/** A statistical model: its fields as a file are those of *_design.tsv */
export type GlmResult = File & {
  /** *_design.json: only subjects have it, as the next three */
  infoId?: string
  /** *_desc-adjusted_design.tsv */
  adjustedId?: string
  /** *_desc-filtered_design.tsv: optional */
  filteredId?: string
  /** *_events.tsv: of all the runs, one after the other */
  eventsId?: string
  /** *_desc-subjects_design.tsv: only groups have it */
  rowsId?: string
  /** The scan with the adjusted data: the signal, or the maps of the subjects */
  dataId?: string
  /** Contents of *_design.json; only returned by get(), as the next ones */
  info?: Metadata
  /** The rows of *_design.tsv, whose first one has the names of the columns */
  design?: string[][]
  /** Those of *_desc-adjusted_design.tsv */
  adjusted?: string[][]
  /** Those of *_desc-filtered_design.tsv, with the same columns as the design */
  filtered?: string[][]
  /** Those of *_events.tsv */
  events?: string[][]
  /** Subject, group and condition of each row of the design */
  rows?: string[][]
}

type Comparable = string | number | undefined
type Clause<T> = {
  [K in keyof T as T[K] extends Comparable ? K : never]?:
    | T[K]
    | {
        $ne?: T[K]
        $in?: T[K][]
        $nin?: T[K][]
        $gt?: T[K]
        $gte?: T[K]
        $lt?: T[K]
        $lte?: T[K]
        $like?: string
      }
}
export type QuerySyntax<T> = Clause<T> & {
  $limit?: number
  $skip?: number
  $sort?: { [K in keyof T]?: 1 | -1 }
  $or?: Clause<T>[]
  $and?: (Clause<T> & { $or?: Clause<T>[] })[]
}

export type DatasetQuery = QuerySyntax<Dataset>
export type SubjectQuery = QuerySyntax<Subject>
export type SessionQuery = QuerySyntax<Session>
export type TaskQuery = QuerySyntax<Task>
export type ScanQuery = QuerySyntax<Scan>
export type GlmResultQuery = QuerySyntax<GlmResult>
export type FileQuery = QuerySyntax<File>

export type BidsServices = {
  'bids/datasets': Dataset
  'bids/subjects': Subject
  'bids/sessions': Session
  'bids/tasks': Task
  'bids/scans': Scan
  'bids/glmresults': GlmResult
  'bids/files': File
}
export type BidsService = keyof BidsServices
export type BidsRecord = BidsServices[BidsService]

/** Sent by /events when a dataset is added or removed, or its files change */
export type DatasetChange = { id: string; name: string }

export type AuthStatus = {
  /** The server has no plugins: everybody has the same permissions */
  isOpen: boolean
  /** How users can log in, to see more datasets: with another page or a password */
  logins: ('redirect' | 'password')[]
  /** Who logged in */
  user?: { id: string; name: string; email?: string }
  /** Subjects that can be seen, when the rest of their dataset cannot */
  subjects: { id: string; name: string; datasetId: string }[]
  /** The "authorization" header of this request is not valid */
  isRefused: boolean
  /** Whether the user can add and remove datasets: see also Dataset.canEdit */
  canManage: boolean
  /** App that shows the images: see ServerOptions */
  viewerUrl?: string
}
