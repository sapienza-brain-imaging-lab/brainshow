import { isOnSurface, type Scan } from '@brainshow/bids/client'

/**
 * The name of a space, or of a topology, among those of a subject: it is the
 * same for all of them, e.g. "native ses-1" instead of "<dataset>/sub-1/ses-1"
 */
export function getLocalName(name: string, datasetId: string, owner: string) {
  const native = `${datasetId}/${owner}`
  return name === native || name.startsWith(`${native}/`)
    ? `native${name.slice(native.length).replaceAll('/', ' ')}`
    : name
}

const withoutSession = (name: string) => name.replace(/ ses-\w+/, '')

/** Local names, without the session if there is no doubt */
export function getLabels(names: string[]) {
  const short = names.map(withoutSession)
  return names.map((name, i) =>
    short.filter((other) => other === short[i]).length > 1 ? name : short[i]!
  )
}

/** The requested name or, if the subject has other sessions, a similar one */
export const findName = (names: string[], requested: string | null) =>
  requested === null
    ? undefined
    : (names.find((name) => name === requested) ??
      names.find((name) => withoutSession(name) === withoutSession(requested)))

/** The page of a dataset or of a scan, with its subject, or group, and spaces */
export function getSearch({ dataset, scan }: { dataset: string; scan?: Scan }) {
  const params = new URLSearchParams({ dataset })
  if (scan) {
    const { id, subject, group, topology, coordinateSpace, dataType } = scan
    const owner = subject ? `sub-${subject}` : `group-${group}`
    const add = (key: string, name?: string) =>
      name && params.set(key, getLocalName(name, dataset, owner))
    params.set('of', owner)
    // The coordinates of a CIFTI file are only those of its subcortical part
    if (dataType === 'surface' || !isOnSurface(scan))
      add('space', coordinateSpace)
    add('topology', topology)
    params.set('image', id)
  }
  return `?${params}`
}
