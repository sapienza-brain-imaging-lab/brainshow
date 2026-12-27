import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query'
import type { BidsService, BidsServices, QuerySyntax } from '../../shared'
import type { Paginated } from '../api/client'
import { useBidsClient } from './context'
import { options, recordsKey, useSessionCheck } from './queries'

export type RecordQuery<S extends BidsService> = Omit<
  QuerySyntax<BidsServices[S]>,
  '$limit' | '$skip'
>

function useService<S extends BidsService>(name: S) {
  const client = useBidsClient()
  const check = useSessionCheck()
  const service = client.service(name)
  return {
    key: [...recordsKey(client), name],
    find: (
      query: RecordQuery<S>,
      $limit: number,
      $skip: number,
      signal: AbortSignal
    ): Promise<Paginated<BidsServices[S]>> =>
      check(
        service.find({
          query: { ...query, $limit, $skip } as QuerySyntax<BidsServices[S]>,
          connection: { signal }
        })
      ),
    get: (id: string, signal: AbortSignal) =>
      check(service.get(id, { connection: { signal } }))
  }
}

/** Pages of records, to be shown in a list that grows while scrolling */
export function useRecords<S extends BidsService>(
  name: S,
  query: RecordQuery<S> = {} as RecordQuery<S>,
  pageSize = 50
) {
  const service = useService(name)
  return useInfiniteQuery({
    ...options,
    queryKey: [...service.key, 'pages', pageSize, query],
    queryFn: ({ pageParam, signal }) =>
      service.find(query, pageSize, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: ({ skip, total, data }) =>
      data.length > 0 && skip + data.length < total
        ? skip + data.length
        : undefined
  })
}

/** All the records together, e.g. for menus and filters */
export function useAllRecords<S extends BidsService>(
  name: S,
  query: RecordQuery<S> = {} as RecordQuery<S>
) {
  const service = useService(name)
  return useQuery({
    ...options,
    queryKey: [...service.key, 'all', query],
    queryFn: async ({ signal }) => {
      const records: BidsServices[S][] = []
      while (true) {
        const page = await service.find(query, 1000, records.length, signal)
        records.push(...page.data)
        if (page.data.length === 0 || records.length >= page.total)
          return records
      }
    }
  })
}

/** A single record, including its metadata */
export function useRecord<S extends BidsService>(name: S, id: string) {
  const service = useService(name)
  return useQuery({
    ...options,
    queryKey: [...service.key, 'one', id],
    queryFn: ({ signal }) => service.get(id, signal)
  })
}

/** The contents of a file, if there is one */
export function useFileText(fileId?: string) {
  const client = useBidsClient()
  const check = useSessionCheck()
  return useQuery({
    ...options,
    queryKey: [...recordsKey(client), 'text', fileId],
    queryFn: ({ signal }) => check(client.readText(fileId!, signal)),
    enabled: fileId !== undefined
  })
}

/** Like `useRecord`, for a few records. Those that cannot be read are missing */
export function useRecordsById<S extends BidsService>(name: S, ids: string[]) {
  const service = useService(name)
  return useQueries({
    queries: ids.map((id) => ({
      ...options,
      queryKey: [...service.key, 'one', id],
      queryFn: ({ signal }: { signal: AbortSignal }) => service.get(id, signal)
    })),
    combine: (results) => ({
      isPending: results.some(({ isPending }) => isPending),
      data: results.flatMap(({ data }) => (data ? [data] : []))
    })
  })
}
