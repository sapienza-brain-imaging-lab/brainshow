import type { BidsEntities, BidsFile } from './types'

/** BIDS filename keys, in the order in which they appear in filenames */
export const bidsEntityMap: Record<string, keyof BidsEntities> = {
  sub: 'subject',
  group: 'group',
  ses: 'session',
  sample: 'sample',
  task: 'task',
  tracksys: 'trackingSystem',
  acq: 'acquisition',
  nuc: 'nucleus',
  voi: 'volumeOfInterest',
  ce: 'contrastEnhancingAgent',
  trc: 'tracer',
  stain: 'stain',
  rec: 'reconstruction',
  dir: 'phaseEncodingDirection',
  run: 'run',
  mod: 'correspondingModality',
  echo: 'echo',
  flip: 'flipAngle',
  inv: 'inversionTime',
  mt: 'magnetizationTransfer',
  part: 'part',
  proc: 'processed',
  hemi: 'hemisphere',
  space: 'space',
  split: 'split',
  recording: 'recording',
  chunk: 'chunk',
  seg: 'segmentation',
  res: 'resolution',
  den: 'density',
  label: 'label',
  desc: 'description',
  from: 'from',
  to: 'to',
  mode: 'mode',
  condition: 'condition',
  contrast: 'contrast',
  stat: 'statisticalTest'
}

export const bidsEntities = Object.values(bidsEntityMap)

export const numericEntities: ReadonlySet<keyof BidsEntities> = new Set([
  'run',
  'echo',
  'flipAngle',
  'inversionTime',
  'split',
  'chunk',
  'resolution'
] as const)

const bidsReverseMap = Object.fromEntries(
  Object.entries(bidsEntityMap).map(([key, value]) => [value, key])
)

/** Name of a file, without the .gz extension */
export function getBidsName(file: BidsFile & { path?: string }) {
  if (file.path) return file.path.split('/').pop()!.replace(/\.gz$/, '')
  if (file.suffix === 'description') return 'dataset_description.json'
  let name = ''
  for (const key of bidsEntities) {
    if (file[key] !== undefined) name += `${bidsReverseMap[key]}-${file[key]}_`
  }
  return name + file.suffix + (file.extension ? `.${file.extension}` : '')
}

export function getBidsEntities(file: BidsEntities): BidsEntities {
  return Object.fromEntries(
    bidsEntities
      .filter((key) => file[key] !== undefined && file[key] !== null)
      .map((key) => [key, file[key]])
  )
}

/** The group whose files are also for all the subjects, and the other groups */
export const everybody = 'all'
