import {
  Accordion,
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { IconPlus, IconTrash } from '@tabler/icons-react'
import { type FormEvent, useState } from 'react'
import {
  useAddDerivative,
  useRecord,
  useRefreshDataset,
  useRemoveDerivative
} from '../../client'
import { PropertyList } from '../common/PropertyList'
import { RecordDetails } from '../records/RecordDetails'

type DatasetInfoProps = { datasetId: string }

/**
 * Descriptions of a dataset and of its derivatives, which can be added and
 * removed by administrators and by the users listed in the dataset
 */
export const DatasetInfo = ({ datasetId }: DatasetInfoProps) => (
  <Stack>
    <Group justify="space-between">
      <RefreshButton datasetId={datasetId} />
      <AddButton datasetId={datasetId} />
    </Group>
    <Descriptions datasetId={datasetId} />
  </Stack>
)

const AddButton = ({ datasetId }: DatasetInfoProps) => {
  const { data: dataset } = useRecord('bids/datasets', datasetId)
  const [opened, setOpened] = useState(false)
  if (!dataset?.canEdit) return null
  return (
    <>
      <Button
        size="xs"
        leftSection={<IconPlus size={16} />}
        onClick={() => setOpened(true)}
      >
        Add a derivative
      </Button>
      {opened && (
        <AddDialog datasetId={datasetId} onClose={() => setOpened(false)} />
      )}
    </>
  )
}

type DialogProps = DatasetInfoProps & { onClose: () => void }

const AddDialog = ({ datasetId, onClose }: DialogProps) => {
  const [path, setPath] = useState('')
  const { mutate: add, isPending, error, reset } = useAddDerivative(datasetId)
  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    add(path.trim(), { onSuccess: onClose })
  }
  return (
    <Modal opened onClose={onClose} title="Add a derivative" centered>
      <form onSubmit={handleSubmit}>
        <Stack>
          <TextInput
            data-autofocus
            label="Folder"
            description="Full path on the server. Whoever sees this dataset will see it."
            placeholder="/data/my-derivative"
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
          />
          <Group justify="end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={isPending}
              disabled={path.trim() === ''}
            >
              Add
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  )
}

type RemoveDialogProps = DialogProps & { name: string }

const RemoveDialog = ({ datasetId, name, onClose }: RemoveDialogProps) => {
  const { mutate: remove, isPending, error } = useRemoveDerivative(datasetId)
  return (
    <Modal opened onClose={onClose} title={`Remove ${name}?`} centered>
      <Stack>
        <Text size="sm">
          The derivative will no longer be available here, for anyone. No files
          will be deleted, and it can be added again.
        </Text>
        {error && <Alert color="red">{error.message}</Alert>}
        <Group justify="end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            color="red"
            loading={isPending}
            onClick={() => remove(name, { onSuccess: onClose })}
          >
            Remove
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

/** Changes are not always noticed by the server, e.g. in network folders */
const RefreshButton = ({ datasetId }: DatasetInfoProps) => {
  const { mutate, isPending, isSuccess, error } = useRefreshDataset()
  return (
    <Group gap="sm">
      <Button
        variant="default"
        size="xs"
        loading={isPending}
        onClick={() => mutate(datasetId)}
      >
        Check for new files
      </Button>
      <Text size="sm" c={error ? 'red' : 'dimmed'} role="status">
        {error ? error.message : isSuccess && 'The list of files is up to date'}
      </Text>
    </Group>
  )
}

const Descriptions = ({ datasetId }: DatasetInfoProps) => {
  const [removing, setRemoving] = useState<string>()
  return (
    <>
      <RecordDetails service="bids/datasets" id={datasetId}>
        {({ derivative = {}, canEdit }) => (
          <Accordion
            variant="separated"
            multiple
            defaultValue={Object.keys(derivative)}
          >
            {Object.entries(derivative).map(([folder, item]) => (
              <Accordion.Item key={folder} value={folder}>
                <Group gap={0} wrap="nowrap">
                  <Accordion.Control>
                    <Group>
                      <Text>{folder}</Text>
                      <Text size="sm" c="dimmed">
                        {item.name}, BIDS {item.version}
                      </Text>
                    </Group>
                  </Accordion.Control>
                  {canEdit && item.linked && (
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      mr="sm"
                      aria-label={`Remove ${folder}`}
                      onClick={() => setRemoving(folder)}
                    >
                      <IconTrash size={18} />
                    </ActionIcon>
                  )}
                </Group>
                <Accordion.Panel>
                  <PropertyList record={item.description} />
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        )}
      </RecordDetails>
      {removing !== undefined && (
        <RemoveDialog
          datasetId={datasetId}
          name={removing}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  )
}
