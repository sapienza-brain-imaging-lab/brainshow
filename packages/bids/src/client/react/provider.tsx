import type { BrainshowClient } from '@brainshow/data'
import { BrainshowProvider } from '@brainshow/data/react'
import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useMemo, useRef } from 'react'
import { createBidsBrainshowClient } from '../api/brainshow'
import type { BidsClient } from '../api/client'
import { useAuth } from './auth'
import { BidsContext, useBidsClient } from './context'
import { recordsKey } from './queries'

export type BidsProviderProps = {
  client: BidsClient
  /** To add plugins or hooks, as given by createBidsBrainshowClient() */
  brainshowClient?: BrainshowClient
  children?: ReactNode
}

/**
 * Gives access to a server to all hooks and components. It must be inside a
 * QueryClientProvider. Data are refreshed when the datasets change.
 */
export const BidsProvider = ({
  client,
  brainshowClient: givenClient,
  children
}: BidsProviderProps) => {
  const brainshowClient = useMemo(
    () => givenClient ?? createBidsBrainshowClient(client),
    [givenClient, client]
  )
  return (
    <BidsContext.Provider value={client}>
      <ChangeListener />
      <BrainshowProvider client={brainshowClient}>{children}</BrainshowProvider>
    </BidsContext.Provider>
  )
}

const ChangeListener = () => {
  const client = useBidsClient()
  const queryClient = useQueryClient()
  const { isReady, user, subjects } = useAuth()
  const identity = [user?.id, ...subjects.map(({ id }) => id)].join('/')
  const previous = useRef(identity)
  useEffect(() => {
    if (!isReady) return
    const refresh = () =>
      queryClient.invalidateQueries({ queryKey: recordsKey(client) })
    // Other data can be seen now, e.g. because the session has expired
    if (previous.current !== identity) refresh()
    previous.current = identity
    // Browsers cannot send headers here: what depends on them is not listened to
    return client.listen(refresh)
  }, [client, queryClient, isReady, identity])
  return null
}
