import { createContext, createElement, type ReactNode, useContext } from 'react'
import type { BrainshowClient } from '#/client'
import type { BrainshowClientImpl } from '#/client/client'
import type { Query } from '#/core'

const BrainshowContext = createContext<BrainshowClient | undefined>(undefined)

export type BrainshowProviderProps = {
  client: BrainshowClient
  children?: ReactNode
}

/** Gives a client to all the hooks: create it outside of the components */
export const BrainshowProvider = ({
  client,
  children
}: BrainshowProviderProps) =>
  createElement(BrainshowContext.Provider, { value: client }, children)

/** To open images and meshes: they can only be used inside the same provider */
export function useBrainshowClient(): BrainshowClient {
  const client = useContext(BrainshowContext)
  if (!client)
    throw new Error('The hooks of @brainshow/data need a BrainshowProvider')
  return client
}

/** Where the results of some queries are kept */
export function useQueryClientOf(queries: readonly Query<any>[]) {
  const client = useBrainshowClient()
  if (queries.some((query) => !query.belongsTo(client)))
    throw new Error(
      'This image or mesh was opened by a client that is not the one of the BrainshowProvider'
    )
  return (client as BrainshowClientImpl).queryClient
}
