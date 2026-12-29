import { useListedDatasets, useRecord } from '@brainshow/bids/client'
import { ErrorMessage, LoginButton } from '@brainshow/bids/ui'
import { Center, Loader, NavLink, Stack, Text, Title } from '@mantine/core'
import { IconDatabase } from '@tabler/icons-react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { getSearch, readFilter } from './address'
import { BrainShow } from './BrainShow'

/**
 * The address of the page tells what to show: "?dataset=<id>", and the scan to
 * be shown at first with "&image=<id>". The maps in the menus can be only those of a
 * "&project=<name>", a "&derivative=<folder>" or a "&result=<id>"
 */
export const App = () => {
  const { data: datasets, error } = useListedDatasets()
  const [params] = useSearchParams()
  if (error) return <ErrorMessage error={error} />
  if (!datasets) return <PageLoader />

  const id = params.get('dataset')
  if (id === null)
    return (
      <Center mih="100vh" p="md">
        <Stack w={320}>
          <Title order={1} size="h2">
            BrainShow
          </Title>
          {datasets.length === 0 && <Text>No datasets are available.</Text>}
          <div>
            {datasets.map(({ id, name }) => (
              <NavLink
                key={id}
                component={Link}
                to={getSearch({ dataset: id })}
                label={name}
                leftSection={<IconDatabase size={18} />}
              />
            ))}
          </div>
          <LoginButton />
        </Stack>
      </Center>
    )

  if (!datasets.some((dataset) => dataset.id === id))
    return (
      <Center h="100vh">
        <Title order={2}>Dataset not found</Title>
      </Center>
    )
  const image = params.get('image')
  if (image !== null && !params.has('of'))
    return <ImageRedirect datasetId={id} imageId={image} />
  return <BrainShow key={id} datasetId={id} />
}

type ImageRedirectProps = { datasetId: string; imageId: string }

/** Finds whose image it is, and in which space */
const ImageRedirect = ({ datasetId, imageId }: ImageRedirectProps) => {
  const { data: scan, error } = useRecord('bids/scans', imageId)
  const [params] = useSearchParams()
  if (error) return <ErrorMessage error={error} />
  if (!scan) return <PageLoader />
  const filter = readFilter(params)
  return (
    <Navigate to={getSearch({ dataset: datasetId, scan, filter })} replace />
  )
}

const PageLoader = () => (
  <Center h="100vh">
    <Loader />
  </Center>
)
