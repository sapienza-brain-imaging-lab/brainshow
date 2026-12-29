import { getBidsName, type Result } from '../../client'

/** For a menu: by derivative, each with a name such as "sub-01_task-rest_space-fsLR" */
export const getResultOptions = (results: Result[]) =>
  [...Map.groupBy(results, ({ derivative }) => derivative)].map(
    ([group, results]) => ({
      group,
      items: results.map((result) => ({
        value: result.id,
        // Paths do not always have the group. The suffix is that of the main file
        label: getBidsName({ ...result, path: undefined }).replace(
          /_[^_]*$/,
          ''
        )
      }))
    })
  )
