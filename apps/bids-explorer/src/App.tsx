import {
  type Dataset,
  type Scan,
  useAuth,
  useListedDatasets
} from '@brainshow/bids/client'
import {
  DatasetInfo,
  DatasetManager,
  ErrorMessage,
  ScanTable,
  SessionTable,
  SubjectTable
} from '@brainshow/bids/ui'
import { GlmResultTable } from '@brainshow/glm/ui'
import { Center, Loader, Stack, Text, Title } from '@mantine/core'
import type { ReactNode } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { getBrainShowUrl } from './brainshow'
import { Layout } from './Layout'
import {
  OpenButton,
  OpenMapsButton,
  type OpenMapsButtonProps
} from './OpenButton'

export const App = () => {
  const { canManage, user, viewerUrl, extensions } = useAuth()
  const { data: datasets, error } = useListedDatasets()
  if (error) return <ErrorMessage error={error} />
  if (!datasets)
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    )
  const scanActions = ({ id, datasetId, subject, group }: Scan) =>
    viewerUrl &&
    (subject || group) && (
      <OpenButton url={getBrainShowUrl(viewerUrl, datasetId, { image: id })} />
    )
  const openMaps = (maps: Omit<OpenMapsButtonProps, 'viewerUrl'>) =>
    viewerUrl && <OpenMapsButton viewerUrl={viewerUrl} {...maps} />

  const page = (
    title: string | ((dataset: Dataset) => string),
    content: (dataset: Dataset) => ReactNode
  ) => (
    <DatasetPage datasets={datasets}>
      {(dataset) => (
        <Stack gap="sm">
          <Title order={2}>
            {typeof title === 'string' ? title : title(dataset)}
          </Title>
          {content(dataset)}
        </Stack>
      )}
    </DatasetPage>
  )

  return (
    <Routes>
      <Route element={<Layout datasets={datasets} />}>
        {canManage && (
          <Route
            path="/datasets"
            element={
              <Stack>
                <Title order={2}>Manage datasets</Title>
                <DatasetManager />
              </Stack>
            }
          />
        )}
        <Route path="/datasets/:datasetId">
          <Route
            index
            element={page(
              ({ name }) => name,
              ({ id }) => <DatasetInfo key={id} datasetId={id} />
            )}
          />
          <Route
            path="subjects"
            element={page('Subjects', ({ id }) => (
              <SubjectTable key={id} datasetId={id} />
            ))}
          />
          <Route
            path="sessions"
            element={page('Sessions', ({ id }) => (
              <SessionTable key={id} datasetId={id} />
            ))}
          />
          <Route
            path="images"
            element={page('Images', ({ id }) => (
              <ScanTable
                key={id}
                datasetId={id}
                dataType="image"
                actions={scanActions}
              />
            ))}
          />
          <Route
            path="surfaces"
            element={page('Surfaces', ({ id }) => (
              <ScanTable
                key={id}
                datasetId={id}
                dataType="surface"
                actions={scanActions}
              />
            ))}
          />
          {extensions.includes('glm') && (
            <Route
              path="glms"
              element={page('GLMs', ({ id: datasetId }) => (
                <GlmResultTable
                  key={datasetId}
                  datasetId={datasetId}
                  actions={({ id, derivative }) =>
                    openMaps({ datasetId, derivative, result: id })
                  }
                />
              ))}
            />
          )}
        </Route>
        <Route
          path="*"
          element={
            datasets[0] ? (
              <Navigate to={`/datasets/${datasets[0].id}`} replace />
            ) : canManage ? (
              <Navigate to="/datasets" replace />
            ) : (
              <Text>
                No datasets are available
                {user?.email && ` for ${user.email}`}.
              </Text>
            )
          }
        />
      </Route>
    </Routes>
  )
}

type DatasetPageProps = {
  datasets: Dataset[]
  children: (dataset: Dataset) => ReactNode
}

const DatasetPage = ({ datasets, children }: DatasetPageProps) => {
  const { datasetId } = useParams()
  const dataset = datasets.find(({ id }) => id === datasetId)
  return dataset ? (
    children(dataset)
  ) : (
    <Title order={2}>Dataset not found</Title>
  )
}
