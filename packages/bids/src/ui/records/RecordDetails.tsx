import { Center, Loader } from '@mantine/core'
import type { ReactNode } from 'react'
import { type BidsService, type BidsServices, useRecord } from '../../client'
import { ErrorMessage } from '../common/ErrorMessage'

export type RecordDetailsProps<S extends BidsService> = {
  service: S
  id: string
  children: (record: BidsServices[S]) => ReactNode
}

/** Loads a complete record, including the metadata that are not in the lists */
export const RecordDetails = <S extends BidsService>({
  service,
  id,
  children
}: RecordDetailsProps<S>) => {
  const { data, error } = useRecord(service, id)
  if (data) return children(data)
  return error ? (
    <ErrorMessage error={error} />
  ) : (
    <Center p="md">
      <Loader size="sm" />
    </Center>
  )
}
