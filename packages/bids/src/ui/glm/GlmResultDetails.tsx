import {
  Center,
  Code,
  Grid,
  Loader,
  SegmentedControl,
  Stack,
  Title
} from '@mantine/core'
import { type ReactNode, useState } from 'react'
import { useFileText } from '../../client'
import { ErrorMessage } from '../common/ErrorMessage'
import { RecordDetails } from '../records/RecordDetails'
import { TsvTable } from './TsvTable'

const height = 500

/** The design matrix of a statistical model, next to its description */
export const GlmResultDetails = ({ id }: { id: string }) => (
  <RecordDetails service="bids/glmresults" id={id}>
    {({ imageId, design = [], info, events, rows }) => (
      <Grid>
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Alternatives
            label="Design matrix"
            contents={{
              Figure: imageId && <DesignImage fileId={imageId} />,
              Table: <TsvTable rows={design} height={height} />
            }}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Alternatives
            label={rows ? 'Rows of the design matrix' : 'Description'}
            contents={{
              Properties: info && (
                <Code
                  block
                  mah={height}
                  style={{ overflow: 'auto', contain: 'inline-size' }}
                >
                  {JSON.stringify(info, null, 2)}
                </Code>
              ),
              Events: events && (
                <TsvTable
                  rows={events}
                  textColumns={['trial_type']}
                  height={height}
                />
              ),
              Rows: rows && (
                <TsvTable
                  rows={rows}
                  textColumns={['subject', 'group', 'condition']}
                  height={height}
                />
              )
            }}
          />
        </Grid.Col>
      </Grid>
    )}
  </RecordDetails>
)

type AlternativesProps = {
  label: string
  /** By name: those that are missing cannot be chosen */
  contents: Record<string, ReactNode>
}

/** Shows one content at a time, at first the first one */
const Alternatives = ({ label, contents }: AlternativesProps) => {
  const names = Object.keys(contents).filter((name) => contents[name])
  const [selected = names[0]!, setSelected] = useState<string>()
  return (
    <Stack gap="xs" align="flex-start">
      {names.length > 1 ? (
        <SegmentedControl
          aria-label={label}
          size="xs"
          data={names}
          value={selected}
          onChange={setSelected}
        />
      ) : (
        <Title order={3} size="h6">
          {label}
        </Title>
      )}
      <div style={{ width: '100%' }}>{contents[selected]}</div>
    </Stack>
  )
}

/** The server needs the headers of the client: an address would not be enough */
const DesignImage = ({ fileId }: { fileId: string }) => {
  const { data, error } = useFileText(fileId)
  if (error) return <ErrorMessage error={error} />
  if (data === undefined)
    return (
      <Center h={height}>
        <Loader size="sm" />
      </Center>
    )
  return (
    <img
      src={`data:image/svg+xml,${encodeURIComponent(data)}`}
      alt="Design matrix"
      style={{
        display: 'block',
        maxWidth: '100%',
        maxHeight: height,
        background: 'white'
      }}
    />
  )
}
