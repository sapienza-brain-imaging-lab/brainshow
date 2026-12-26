import { createContext, useContext } from 'react'
import type { BidsClient } from '../api/client'

export const BidsContext = createContext<BidsClient | undefined>(undefined)

export function useBidsClient() {
  const client = useContext(BidsContext)
  if (!client) throw new Error('This must be used inside a BidsProvider')
  return client
}
