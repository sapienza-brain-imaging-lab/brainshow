import { makeId } from '../ids'
import type { IndexedFile } from './indexer'

const suffix = '_design.tsv'

/**
 * The statistical models of the "func" folders of derivatives: files with the same
 * name up to "_design.tsv", whose meaning is in the type GlmResult
 */
export function findGlmResults(files: IndexedFile[]) {
  const byPath = new Map(files.map((file) => [file.path, file]))
  return files.flatMap((file) => {
    const { path, type, derivative, description, subject } = file
    if (
      !path.endsWith(suffix) ||
      type !== 'func' ||
      derivative === 'raw' ||
      description
    )
      return []
    const find = (end: string) =>
      byPath.get(`${path.slice(0, -suffix.length)}_${end}`)
    // Other programs, e.g. XCP-D, only have some of them
    const required = subject
      ? {
          infoId: find('design.json'),
          adjustedId: find('desc-adjusted_design.tsv'),
          eventsId: find('events.tsv')
        }
      : { rowsId: find('desc-subjects_design.tsv') }
    if (Object.values(required).some((file) => !file)) return []
    return [
      {
        file,
        id: makeId(file.id, 'glm'),
        ...Object.fromEntries(
          Object.entries(required).map(([key, file]) => [key, file!.id])
        ),
        // Not saved by previous versions of the toolbox
        filteredId: find('desc-filtered_design.tsv')?.id,
        data: find(
          subject
            ? 'desc-adjusted_bold.dtseries.nii'
            : 'desc-subjects_boldmap.dscalar.nii'
        )
      }
    ]
  })
}
