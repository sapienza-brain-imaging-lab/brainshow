import {
  type QueryObserverResult,
  useQueries as useTanstackQueries,
  useQuery as useTanstackQuery,
} from "@tanstack/react-query"
import { useCallback, useMemo, useSyncExternalStore } from "react"
import type { LoadingProgress, Query, QueryResults } from "#/core"
import { useBrainshowClient, useQueryClientOf } from "./context"

const emptyArray: unknown[] = []

export function useQuery<T extends QueryResults>(
  query: Query<T>,
  enabled: boolean = true,
) {
  return useTanstackQuery(
    {
      ...query.queryParams,
      enabled,
    },
    useQueryClientOf([query]),
  )
}

export function useQueryResult<T extends QueryResults>(
  query: Query<T>,
  enabled: boolean = true,
) {
  return useQuery(query, enabled).data
}

/**
 * The data that other components have loaded, if any. Unlike a disabled query,
 * this never changes the way in which the data are loaded.
 */
export function useCachedResult<T extends QueryResults>(query: Query<T>) {
  const queryClient = useQueryClientOf([query])
  const subscribe = useCallback(
    (listener: () => void) => queryClient.getQueryCache().subscribe(listener),
    [queryClient],
  )
  return useSyncExternalStore(subscribe, () => query.getData())
}

/**
 * How much has been loaded of some images or meshes, all together. It does not
 * load them.
 */
export function useProgress(
  queries: Query<any> | readonly Query<any>[],
): LoadingProgress {
  // A string, as the same progress must give the same value
  const client = useBrainshowClient()
  const all = [queries].flat() as Query<any>[]
  useQueryClientOf(all)
  const subscribe = useCallback(
    (listener: () => void) => client.subscribeToProgress(listener),
    [client],
  )
  const getProgress = () => JSON.stringify(client.getProgress(all))
  const progress = useSyncExternalStore(subscribe, getProgress, getProgress)
  return useMemo(() => JSON.parse(progress), [progress])
}

export function useQueries<T extends QueryResults>(
  queries: Query<T>[],
  enabled: boolean = true,
) {
  return useTanstackQueries(
    {
      queries: queries.map(({ queryParams }) => ({ ...queryParams, enabled })),
    },
    useQueryClientOf(queries),
  )
}

export function useQueriesResults<T extends QueryResults>(
  queries: Query<T>[],
  enabled: boolean = true,
) {
  return useTanstackQueries(
    {
      queries: queries.map(({ queryParams }) => ({ ...queryParams, enabled })),
      combine: extractQueryResults,
    },
    useQueryClientOf(queries),
  )
}

export function useLoadedQueries<T extends Query<any>>(
  queries: T[],
  enabled: boolean = true,
) {
  // Those without data keep their place: they can be before the others
  const data = useTanstackQueries(
    {
      queries: queries.map(({ queryParams }) => ({ ...queryParams, enabled })),
      combine: extractData,
    },
    useQueryClientOf(queries),
  )
  return useMemo(
    () =>
      enabled
        ? queries.filter((_, i) => data[i] !== undefined)
        : (emptyArray as T[]),
    [queries, data, enabled],
  )
}

const extractData = (results: QueryObserverResult[]) =>
  results.map(({ data }) => data)

function extractQueryResults<T extends QueryResults>(
  results: QueryObserverResult<T>[],
): T[] {
  return results
    .map((result) => result.data)
    .filter((result) => result !== undefined)
}
