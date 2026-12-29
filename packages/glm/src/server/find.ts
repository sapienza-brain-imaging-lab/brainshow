import {
  type FoundResult,
  findApplicable,
  type IndexedFile
} from '@brainshow/bids/server'

const suffix = '_design.tsv'

/**
 * The statistical models of the "func" folders of derivatives: files with the same
 * name up to "_design.tsv", whose meaning is in the type GlmContents. The images that
 * belong to them are in the same folder, that can have models of many spaces or tasks.
 */
export function findModels(files: IndexedFile[]): FoundResult[] {
  const byPath = new Map(files.map((file) => [file.path, file]))
  const models = files.flatMap((file) => {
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
          info: find('design.json'),
          adjusted: find('desc-adjusted_design.tsv'),
          events: find('events.tsv')
        }
      : { rows: find('desc-subjects_design.tsv') }
    if (Object.values(required).some((file) => !file)) return []
    return [
      {
        file,
        files: {
          design: file,
          ...required,
          // Not saved by previous versions of the toolbox
          filtered: find('desc-filtered_design.tsv'),
          data: find(
            subject
              ? 'desc-adjusted_bold.dtseries.nii'
              : 'desc-subjects_boldmap.dscalar.nii'
          )
        }
      }
    ]
  })
  const designs = Map.groupBy(
    models.map(({ file }) => file),
    ({ parent }) => parent
  )
  const images = Map.groupBy(
    files.filter(({ dataType }) => dataType === 'image'),
    (image) => findApplicable(designs.get(image.parent) ?? [], image)
  )
  return models.map((model) => ({
    ...model,
    images: images.get(model.file) ?? []
  }))
}
