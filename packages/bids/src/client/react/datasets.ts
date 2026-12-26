import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useBidsClient } from './context'
import { options, recordsKey, useSessionCheck } from './queries'
import { useAllRecords } from './records'

/** The datasets for general apps, without those meant for an app of their own */
export function useListedDatasets() {
  const { data, error } = useAllRecords('bids/datasets')
  return { data: data?.filter(({ unlisted }) => !unlisted), error }
}

/** Root datasets, even if not available now, each with its derivatives */
export function useMonitoredDatasets() {
  const client = useBidsClient()
  const check = useSessionCheck()
  return useQuery({
    ...options,
    queryKey: [...recordsKey(client), 'monitored'],
    queryFn: ({ signal }) => check(client.monitored.list(signal))
  })
}

/**
 * Adds a root dataset or a derivative, given its full path on the server. If a
 * derivative is not in the folder of its root, it needs the ID of the latter.
 */
export function useAddDataset() {
  const { monitored } = useBidsClient()
  return useDatasetMutation(
    ({ path, datasetId }: { path: string; datasetId?: string }) =>
      monitored.add(path, datasetId)
  )
}

/** Removes a root dataset or a derivative, given its ID. Keeps the files. */
export function useRemoveDataset() {
  const { monitored } = useBidsClient()
  return useDatasetMutation(monitored.remove)
}

/**
 * Adds a derivative to a dataset whose canEdit is true, given its full path on
 * the server
 */
export function useAddDerivative(datasetId: string) {
  const { derivatives } = useBidsClient()
  return useDatasetMutation((path: string) => derivatives.add(datasetId, path))
}

/** Removes a linked derivative, given the name of its folder. Keeps the files. */
export function useRemoveDerivative(datasetId: string) {
  const { derivatives } = useBidsClient()
  return useDatasetMutation((name: string) =>
    derivatives.remove(datasetId, name)
  )
}

/** Looks for changes in the files of a root dataset, given its ID */
export function useRefreshDataset() {
  return useDatasetMutation(useBidsClient().refresh)
}

function useDatasetMutation<A, T>(change: (argument: A) => Promise<T>) {
  const client = useBidsClient()
  const queryClient = useQueryClient()
  const check = useSessionCheck()
  return useMutation({
    mutationFn: (argument: A) => check(change(argument)),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: recordsKey(client) })
  })
}
