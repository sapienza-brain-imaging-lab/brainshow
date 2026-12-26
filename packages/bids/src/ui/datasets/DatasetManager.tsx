import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  Select,
  Stack,
  Table,
  Text,
  TextInput
} from '@mantine/core'
import { type FormEvent, Fragment, useState } from 'react'
import {
  type MonitoredDataset,
  type MonitoredDerivative,
  useAddDataset,
  useAuth,
  useMonitoredDatasets,
  useRemoveDataset
} from '../../client'
import { ErrorMessage } from '../common/ErrorMessage'

/** List of datasets and derivatives, which can be added and removed */
export const DatasetManager = () => {
  const { isOpen } = useAuth()
  const { data: datasets, error } = useMonitoredDatasets()
  const [selected, setSelected] = useState<
    MonitoredDataset | MonitoredDerivative
  >()
  if (!datasets)
    return error ? (
      <ErrorMessage error={error} />
    ) : (
      <Center p="xl">
        <Loader />
      </Center>
    )

  return (
    <Stack>
      <AddForm datasets={datasets.filter(({ error }) => !error)} />
      {datasets.length === 0 ? (
        <Text c="dimmed">No datasets are being monitored.</Text>
      ) : (
        <Table.ScrollContainer minWidth={500}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Name</Table.Th>
                <Table.Th>Folder</Table.Th>
                {!isOpen && <Table.Th>Visible to</Table.Th>}
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {datasets.map((dataset) => (
                <Fragment key={dataset.id}>
                  <DatasetRow
                    dataset={dataset}
                    onRemove={() => setSelected(dataset)}
                  />
                  {dataset.derivatives.map((derivative) => (
                    <DerivativeRow
                      key={derivative.id}
                      derivative={derivative}
                      onRemove={() => setSelected(derivative)}
                    />
                  ))}
                </Fragment>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {selected && (
        <RemoveDialog
          dataset={selected}
          onClose={() => setSelected(undefined)}
        />
      )}
    </Stack>
  )
}

type AddFormProps = { datasets: MonitoredDataset[] }

const AddForm = ({ datasets }: AddFormProps) => {
  const [path, setPath] = useState('')
  const [datasetId, setDatasetId] = useState<string | null>(null)
  const { mutate: add, isPending, error, reset } = useAddDataset()

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    add(
      { path: path.trim(), datasetId: datasetId ?? undefined },
      {
        onSuccess: () => {
          setPath('')
          setDatasetId(null)
        }
      }
    )
  }

  return (
    <form onSubmit={handleSubmit}>
      <Group align="start" wrap="nowrap">
        <TextInput
          label="Add a dataset"
          description="Full path on the server. Its derivatives are also added."
          placeholder="/data/my-dataset"
          value={path}
          onChange={(event) => {
            setPath(event.currentTarget.value)
            if (error) reset()
          }}
          error={error?.message}
          disabled={isPending}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          flex={1}
          maw={700}
        />
        <Select
          label="Derivative of"
          description="Only if it is in another folder"
          placeholder="None"
          data={datasets.map(({ id, name }) => ({ value: id, label: name }))}
          value={datasetId}
          onChange={(value) => {
            setDatasetId(value)
            if (error) reset()
          }}
          disabled={isPending}
          clearable
          searchable
        />
        {/* Aligned with the input, below its label and description */}
        <Button
          type="submit"
          loading={isPending}
          disabled={path.trim() === ''}
          mt={44}
        >
          Add
        </Button>
      </Group>
      {isPending && (
        <Text size="sm" c="dimmed" mt="xs">
          Reading the names of all the files: it can take some minutes, also if
          you leave this page.
        </Text>
      )}
    </form>
  )
}

type DatasetRowProps = { dataset: MonitoredDataset; onRemove: () => void }

const DatasetRow = ({ dataset, onRemove }: DatasetRowProps) => {
  const { mutate: retry, isPending, error } = useAddDataset()
  const { isOpen } = useAuth()
  const { name, path } = dataset
  const problem = error?.message ?? dataset.error
  return (
    <Table.Tr>
      <Table.Td>{name}</Table.Td>
      <Table.Td style={{ overflowWrap: 'anywhere' }}>
        {path}
        {dataset.error && (
          <Text size="sm" c="orange">
            Not available: {problem}
          </Text>
        )}
      </Table.Td>
      {!isOpen && (
        <Table.Td>
          <AccessDescription dataset={dataset} />
        </Table.Td>
      )}
      <Table.Td>
        <Group justify="end" wrap="nowrap">
          {dataset.error && (
            <Button
              variant="default"
              size="xs"
              loading={isPending}
              onClick={() => retry({ path })}
            >
              Try again
            </Button>
          )}
          <RemoveButton name={name} onClick={onRemove} />
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

const AccessDescription = ({ dataset }: { dataset: MonitoredDataset }) =>
  dataset.visibleTo ?? (
    <>
      Nobody
      {!dataset.error && (
        <Text size="sm" c="orange">
          {dataset.accessError}
        </Text>
      )}
    </>
  )

type DerivativeRowProps = {
  derivative: MonitoredDerivative
  onRemove: () => void
}

const DerivativeRow = ({ derivative, onRemove }: DerivativeRowProps) => {
  const { isOpen } = useAuth()
  return (
    <Table.Tr>
      <Table.Td pl="xl" c="dimmed">
        {derivative.name}
      </Table.Td>
      <Table.Td c="dimmed" style={{ overflowWrap: 'anywhere' }}>
        {derivative.path}
        {derivative.error && (
          <Text size="sm" c="orange">
            Not available: {derivative.error}
          </Text>
        )}
      </Table.Td>
      {/* The same as its root */}
      {!isOpen && <Table.Td />}
      <Table.Td>
        <Group justify="end">
          {derivative.external && (
            <RemoveButton name={derivative.name} onClick={onRemove} />
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

type RemoveButtonProps = { name: string; onClick: () => void }

const RemoveButton = ({ name, onClick }: RemoveButtonProps) => (
  <Button
    variant="subtle"
    color="red"
    size="xs"
    aria-label={`Remove ${name}`}
    onClick={onClick}
  >
    Remove
  </Button>
)

type RemoveDialogProps = {
  dataset: MonitoredDataset | MonitoredDerivative
  onClose: () => void
}

const RemoveDialog = ({ dataset, onClose }: RemoveDialogProps) => {
  const { mutate: remove, isPending, error } = useRemoveDataset()
  const isRoot = 'derivatives' in dataset
  return (
    <Modal opened onClose={onClose} title={`Remove ${dataset.name}?`} centered>
      <Stack>
        <Text size="sm">
          {isRoot && dataset.derivatives.length > 0
            ? 'The dataset and all its derivatives'
            : isRoot
              ? 'The dataset'
              : 'The derivative'}{' '}
          will no longer be available here, for anyone. No files will be
          deleted.
        </Text>
        {isRoot && dataset.configured && (
          <Text size="sm">
            It will come back when the server restarts, because it is in the
            start command.
          </Text>
        )}
        {error && <Alert color="red">{error.message}</Alert>}
        <Group justify="end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={isPending}
            onClick={() => remove(dataset.id, { onSuccess: onClose })}
          >
            Remove
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}
