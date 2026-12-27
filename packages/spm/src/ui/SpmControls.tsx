import {
  ActionIcon,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  Tooltip
} from '@mantine/core'
import { IconChartLine, IconDeviceFloppy, IconTable } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import type { SpmThreshold, ThresholdType } from '#/types'

const corrections: ThresholdType[] = ['unc', 'FWE', 'FDR']

export type SpmControlsProps = {
  threshold: SpmThreshold
  onChange: (threshold: SpmThreshold) => void
  /**
   * The probabilities that can be computed, as given by getThresholdTypes():
   * by default, all of them
   */
  types?: Record<'height' | 'extent', ThresholdType[]>
  /** Whether a StatsPanel is shown, somewhere else */
  tableShown?: boolean
  onShowTable?: () => void
  /** Whether the data of the model are shown, somewhere else */
  signalShown?: boolean
  /** Without it, there is no button: the data may not be available */
  onShowSignal?: () => void
  /** Saves what is shown of the map */
  onSave?: () => void
  isSaving?: boolean
  /** Other icons, below the others */
  tools?: ReactNode
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <Group gap={6} wrap="nowrap">
    <Text size="xs" c="dimmed" w={56} ta="right">
      {label}
    </Text>
    {children}
  </Group>
)

/** Which elements and clusters of a statistical map are shown */
export const SpmControls = ({
  threshold,
  onChange,
  types = { height: corrections, extent: corrections },
  tableShown = false,
  onShowTable,
  signalShown = false,
  onShowSignal,
  onSave,
  isSaving,
  tools
}: SpmControlsProps) => {
  const set = (changes: SpmThreshold) => onChange({ ...threshold, ...changes })
  const getType = (key: 'height' | 'extent') =>
    threshold[`${key}ThresholdType`] ?? (key === 'height' ? 'unc' : 'FDR')
  const isAvailable = (key: 'height' | 'extent') =>
    types[key].includes(getType(key))
  const pValue = (key: 'height' | 'extent') => (
    <NumberInput
      flex={1}
      size="xs"
      min={0}
      max={1}
      step={0.001}
      decimalScale={4}
      hideControls
      disabled={!isAvailable(key)}
      placeholder="not available"
      value={isAvailable(key) ? (threshold[`${key}ThresholdP`] ?? 1) : ''}
      onChange={(value) =>
        // Empty: no threshold
        set({ [`${key}ThresholdP`]: value === '' ? undefined : Number(value) })
      }
      aria-label={`${key} p-value`}
    />
  )
  const correction = (key: 'height' | 'extent') => (
    <Select
      w={76}
      size="xs"
      disabled={types[key].length === 0}
      data={corrections.map((value) => ({
        value,
        label: value,
        disabled: !types[key].includes(value)
      }))}
      allowDeselect={false}
      value={getType(key)}
      onChange={(value) => value && set({ [`${key}ThresholdType`]: value })}
      aria-label="Correction"
    />
  )
  return (
    <Group gap={4} wrap="nowrap" align="flex-start">
      <Stack gap={6} flex={1} miw={0}>
        <Row label="Height">
          {pValue('height')}
          {correction('height')}
        </Row>
        <Row label="Extent">
          {pValue('extent')}
          {correction('extent')}
        </Row>
        <Row label="Cluster >">
          <NumberInput
            flex={1}
            size="xs"
            min={0}
            hideControls
            value={threshold.extentThreshold ?? 0}
            onChange={(value) => set({ extentThreshold: Number(value) || 0 })}
            rightSection={
              <Text size="xs" c="dimmed" pr={8}>
                elements
              </Text>
            }
            rightSectionWidth={70}
            aria-label="Minimum cluster size"
          />
        </Row>
      </Stack>
      <Stack gap={0}>
        <Tool
          label="Clusters and peaks"
          Icon={IconTable}
          active={tableShown}
          onClick={onShowTable}
        />
        {onShowSignal && (
          <Tool
            label="Signal"
            Icon={IconChartLine}
            active={signalShown}
            onClick={onShowSignal}
          />
        )}
        <Tool
          label="Save thresholded map"
          Icon={IconDeviceFloppy}
          onClick={onSave}
          isLoading={isSaving}
        />
        {tools}
      </Stack>
    </Group>
  )
}

type ToolProps = {
  label: string
  Icon: typeof IconTable
  active?: boolean
  isLoading?: boolean
  onClick?: () => void
}

const Tool = ({ label, Icon, active, isLoading, onClick }: ToolProps) => (
  <Tooltip label={label}>
    <ActionIcon
      variant={active ? 'light' : 'subtle'}
      color={active ? 'blue' : 'gray'}
      onClick={onClick}
      loading={isLoading}
      aria-label={label}
    >
      <Icon size={18} />
    </ActionIcon>
  </Tooltip>
)
