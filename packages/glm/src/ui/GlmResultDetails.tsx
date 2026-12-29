import type { Result } from '@brainshow/bids/client'
import { RecordDetails } from '@brainshow/bids/ui'
import {
  Box,
  Code,
  Grid,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Title
} from '@mantine/core'
import { type ReactNode, useState } from 'react'
import type { GlmContents } from '../types'
import { DesignMatrix, DesignOrthogonality } from './DesignMatrix'
import { TsvTable } from './TsvTable'

const height = 500

export type GlmResultDetailsProps = {
  id: string
  /** E.g. links to other pages, above the description */
  actions?: (result: Result) => ReactNode
}

/** The design matrix of a statistical model, next to its description */
export const GlmResultDetails = ({ id, actions }: GlmResultDetailsProps) => (
  <RecordDetails service="bids/results" id={id}>
    {(result) => {
      const glm = result.contents as GlmContents
      const { info, events, rows } = glm
      return (
        <Grid>
          <Grid.Col span={{ base: 12, md: 8 }}>
            <DesignViews glm={glm} />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 4 }}>
            {actions && <Box mb="xs">{actions(result)}</Box>}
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
      )
    }}
  </RecordDetails>
)

/** The original matrix or, if there is one, the filtered one */
const DesignViews = ({ glm }: { glm: GlmContents }) => {
  const { design, filtered } = glm
  const [isFiltered, setFiltered] = useState(false)
  const shown = (isFiltered && filtered) || design
  const choice = filtered && (
    <SegmentedControl
      aria-label="Values"
      size="xs"
      data={['Original', 'Filtered']}
      value={isFiltered ? 'Filtered' : 'Original'}
      onChange={(value) => setFiltered(value === 'Filtered')}
    />
  )
  return (
    <Alternatives
      label="Design matrix"
      contents={{
        Matrix: <DesignMatrix glm={glm} design={shown} height={height} />,
        // Models are estimated with the filtered one
        Orthogonality: (
          <DesignOrthogonality
            glm={glm}
            design={filtered ?? design}
            height={height}
          />
        ),
        Table: <TsvTable rows={shown} height={height} />
      }}
      options={{
        Matrix: choice,
        Orthogonality: filtered && (
          <Text size="xs" c="dimmed">
            Of the filtered matrix
          </Text>
        ),
        Table: choice
      }}
    />
  )
}

type AlternativesProps = {
  label: string
  /** By name: those that are missing cannot be chosen */
  contents: Record<string, ReactNode>
  /** Shown next to the names, for some of them */
  options?: Record<string, ReactNode>
}

/** Shows one content at a time, at first the first one */
const Alternatives = ({ label, contents, options }: AlternativesProps) => {
  const names = Object.keys(contents).filter((name) => contents[name])
  const [selected = names[0]!, setSelected] = useState<string>()
  return (
    <Stack gap="xs" align="flex-start">
      <Group gap="md">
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
        {options?.[selected]}
      </Group>
      <div style={{ width: '100%' }}>{contents[selected]}</div>
    </Stack>
  )
}
