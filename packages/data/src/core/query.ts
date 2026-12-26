import type { QueryFunction, QueryFunctionContext } from '@tanstack/query-core'
import type { BrainshowClientImpl } from '#/client/client'

export type QueryContext = QueryFunctionContext<readonly unknown[], never>
export type QueryResults = Record<string, any>

export class Query<T> {
  readonly queryParams: {
    queryKey: string[]
    queryFn: QueryFunction<T>
  }

  constructor(
    protected readonly client: BrainshowClientImpl,
    queryKey: string[],
    queryFn: QueryFunction<T>,
    readonly parent?: Query<any>,
    /** What is downloaded, to know its progress */
    readonly urls: readonly string[] = parent?.urls ?? []
  ) {
    this.queryParams = {
      queryKey: this.parent
        ? [...this.parent.queryParams.queryKey, 'child', ...queryKey]
        : queryKey,
      queryFn: async (context: QueryContext) => {
        if (this.parent) {
          this.client.keepParent(this, this.parent)
          await this.parent.load()
        }
        return queryFn(context)
      }
    }
  }

  /** Whether this can be used with a client */
  belongsTo(client: unknown) {
    return this.client === client
  }

  private get queryClient() {
    return this.client.queryClient
  }

  get state() {
    return (
      this.queryClient.getQueryState(this.queryParams.queryKey)?.status ??
      'idle'
    )
  }

  get loaded() {
    return (
      this.queryClient.getQueryData(this.queryParams.queryKey) !== undefined
    )
  }

  getData(): T | undefined {
    return this.queryClient.getQueryData<T>(this.queryParams.queryKey)
  }

  setData(data: T | undefined | ((oldData: T | undefined) => T | undefined)) {
    if (this.parent && !this.parent.loaded)
      throw new Error(
        'You cannot set the data of a dependent query whose parent has not been loaded!'
      )
    this.queryClient.setQueryData<T>(this.queryParams.queryKey, data)
    this.queryClient.invalidateQueries(
      {
        queryKey: [...this.queryParams.queryKey, 'child'],
        refetchType: 'active'
      },
      { cancelRefetch: true }
    )
  }

  load() {
    return this.queryClient.query({
      ...this.queryParams,
      staleTime: 'static',
      // Only components try again
      retry: false
    })
  }

  /** By default, only if a component is using it */
  refetch(refetchType: 'active' | 'all' = 'active') {
    return this.queryClient.invalidateQueries(
      { queryKey: this.queryParams.queryKey, refetchType },
      { cancelRefetch: true }
    )
  }
}
