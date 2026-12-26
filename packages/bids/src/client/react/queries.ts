import { useQueryClient } from '@tanstack/react-query'
import { isUnauthorized } from '../api/auth'
import type { BidsClient } from '../api/client'
import { useBidsClient } from './context'

export const authKey = ({ apiUrl }: BidsClient) => ['bids', apiUrl, 'auth']
export const recordsKey = ({ apiUrl }: BidsClient) => [
  'bids',
  apiUrl,
  'records'
]

export const options = {
  // The server tells when something changes
  staleTime: Number.POSITIVE_INFINITY,
  retry: (count: number, error: Error) => {
    const { code = 0 } = error as { code?: number }
    return count < 2 && !(code >= 400 && code < 500)
  }
}

/** Returns a function that notices when the session has expired */
export function useSessionCheck() {
  const client = useBidsClient()
  const queryClient = useQueryClient()
  return async <T>(request: Promise<T>) => {
    try {
      return await request
    } catch (error) {
      if (isUnauthorized(error))
        queryClient.invalidateQueries({ queryKey: authKey(client) })
      throw error
    }
  }
}
