import type { Knex } from 'knex'
import type { TableName } from '../database'
import type { Access } from './types'

/** Files in common that a subject needs. The other ones regard everybody */
const commonFiles = ['labelsId', 'eventsId', 'confoundsId']

/** The records of a table that can be read */
export function selectRecords(
  db: Knex,
  table: TableName,
  { datasetIds, subjects }: Exclude<Access, 'everything'>
) {
  const subjectIds = subjects.map(({ id }) => id)
  const ofSubjects = (from: TableName, column: string) =>
    db(from).whereIn('subjectId', subjectIds).select(column)

  return db(table).where((records) => {
    if (table === 'datasets') {
      records.whereIn('id', [
        ...datasetIds,
        ...subjects.map(({ datasetId }) => datasetId)
      ])
      return
    }
    records.whereIn('datasetId', datasetIds)
    if (subjectIds.length === 0) return
    if (table === 'subjects') records.orWhereIn('id', subjectIds)
    else if (table === 'tasks')
      records.orWhereIn('id', ofSubjects('files', 'taskId'))
    else records.orWhereIn('subjectId', subjectIds)
    // Not those like participants.tsv
    if (table === 'files')
      for (const column of commonFiles)
        records.orWhere((file) =>
          file
            .whereNull('subjectId')
            .whereIn('id', ofSubjects('scans', column).whereNotNull(column))
        )
  })
}
