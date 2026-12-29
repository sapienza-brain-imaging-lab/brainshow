import {
  type BrainImage,
  type BrainMesh,
  type BrainPosition,
  getElement,
  getRegionElements,
  type ShownImage
} from '@brainshow/data'
import {
  useImageData,
  useImagesData,
  useMeshesData,
  useQueries
} from '@brainshow/data/react'
import { getCategoryColor, LoadingStatus } from '@brainshow/view/ui'
import {
  ActionIcon,
  Box,
  Center,
  CloseButton,
  Group,
  SegmentedControl,
  Text,
  Tooltip
} from '@mantine/core'
import { useUncontrolled } from '@mantine/hooks'
import { IconDownload } from '@tabler/icons-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { getResponses, type SignalModel } from '#/signal'
import { type SummaryMethod, summarize } from '#/summary'
import { BarPlot } from './BarPlot'
import { copyPlot, savePlot } from './drawing'
import { moveCondition, sortConditions } from './order'
import { PlaceMenu } from './PlaceMenu'
import { Legend } from './Plot'
import { PlotMenu } from './PlotMenu'
import { TimeCoursePlot, trialOpacity } from './TimeCoursePlot'

type PlotName = 'responses' | 'timeCourse'

/** What the user chooses in the panel */
export type SignalOptions = {
  /** How the signals of a region become one */
  method: SummaryMethod
  /** The time course is only that of time series */
  plot: PlotName
  /** The conditions that are not shown: they can also be of other models */
  hidden: string[]
  /** Of the conditions, also of other models; the others are in alphabetical order */
  order: string[]
  legends: Record<PlotName, boolean>
}

const defaultOptions: SignalOptions = {
  method: 'eigenvariate',
  plot: 'responses',
  hidden: [],
  order: [],
  // Bars have the names of their conditions
  legends: { responses: false, timeCourse: true }
}

export type SignalPanelProps = {
  /** What the model explains, in percentage: a time series, or the maps of subjects */
  data: BrainImage
  /** Also of the downloaded files */
  name: string
  /** Missing while it is loaded */
  model?: SignalModel
  /** If the model cannot be loaded */
  error?: Error
  /** One of the maps of the model, which tells what is at the crosshair */
  image: BrainImage
  /** Those of its surfaces */
  meshes?: BrainMesh[]
  /** The crosshair */
  position?: BrainPosition
  /** Those that can be chosen, instead of the crosshair */
  regions?: ShownImage[]
  /** The ID of the one that is chosen: of atlases, only the area at the crosshair */
  region?: string
  onRegion?: (id?: string) => void
  /** If missing, they are only kept here */
  options?: SignalOptions
  onOptions?: (options: SignalOptions) => void
  /** Shown instead of the name */
  title?: ReactNode
  /** Something to know about the data of a single point: regions do not show it */
  note?: string
  onClose?: () => void
}

const noRegions: ShownImage[] = []

const plotLabels: Record<PlotName, string> = {
  responses: 'Signal change',
  timeCourse: 'Time course'
}

/**
 * The response to each condition at the crosshair, or in a region, and, if the data are a time series,
 * the signal over time. It fills its container.
 */
export const SignalPanel = ({
  data,
  name,
  model,
  error: modelError,
  image,
  meshes,
  position,
  regions = noRegions,
  region: regionId,
  onRegion,
  options: requested,
  onOptions,
  title,
  note,
  onClose
}: SignalPanelProps) => {
  const { data: loaded, error: dataError } = useQueries([data])[0]!
  const shown = useImageData(image, meshes)
  const region = regions.find(({ id }) => id === regionId)
  const regionImages = useMemo(() => (region ? [region.image] : []), [region])
  const [regionData] = useImagesData(regionImages)
  const regionMeshes = useMeshesData(region?.meshes ?? [])
  // Not while rendering, as the lists of images also show it
  useEffect(() => {
    regionData?.image.addMesh(...regionMeshes)
  }, [regionData, regionMeshes])
  const [options, setOptions] = useUncontrolled<SignalOptions>({
    value: requested,
    defaultValue: defaultOptions,
    onChange: onOptions
  })
  const { method, hidden, order, legends } = options
  const change = (changes: Partial<SignalOptions>) =>
    setOptions({ ...options, ...changes })
  const [failure, setFailure] = useState<string>()
  const plotRef = useRef<SVGSVGElement>(null)
  const legendRef = useRef<SVGSVGElement>(null)

  // Also those of the trials that are not in the design. Colors follow this order,
  // so that they do not change when conditions are moved
  const allConditions = useMemo(() => {
    const inDesign = model?.conditions ?? []
    const others = (model?.trials ?? []).map(({ condition }) => condition)
    // The design of each subject can have another order
    return [...new Set([...[...inDesign].sort(), ...others.sort()])]
  }, [model])
  const conditions = sortConditions(allConditions, order)
  const signal = useMemo(() => {
    if (!loaded || !shown || !model || (region && !regionData)) return
    if (region) {
      const elements = getRegionElements(regionData!, position)
      const values = summarize(
        elements.flatMap((some) => loaded.getSeries(some)),
        method
      )
      return { values, responses: values && getResponses(model, values) }
    }
    const place = position && shown.getValueAt(position)
    const values =
      place && summarize(loaded.getSeries({ ...place, ...getElement(place) }))
    return { values, responses: values && getResponses(model, values) }
  }, [loaded, shown, model, position, region, regionData, method])
  // The name of the area
  const label =
    regionData?.render.atlas && position
      ? regionData.getValueAt(position)?.label
      : undefined
  const placeName = region && [region.name, label].filter(Boolean).join(': ')

  const isShown = ({ condition }: { condition: string }) =>
    !hidden.includes(condition)
  const { repetitionTime } = model ?? {}
  const selected = repetitionTime ? options.plot : 'responses'
  const values = selected === 'timeCourse' ? signal?.values : undefined
  const responses = selected === 'responses' ? signal?.responses : undefined
  const hasPlot = !!(values && repetitionTime) || !!responses
  const showLegend = legends[selected]
  const plotProps = {
    svgRef: plotRef,
    getConditionColor: (condition: string) =>
      getCategoryColor(allConditions.indexOf(condition))
  }
  const run = async (action: Promise<void>) => {
    setFailure(undefined)
    try {
      await action
    } catch (error) {
      setFailure((error as Error).message)
    }
  }
  const error = dataError ?? modelError
  return (
    <Box h="100%" display="flex" style={{ flexDirection: 'column' }}>
      <Group justify="space-between" px="sm" py={6} gap="md" wrap="nowrap">
        {title ?? (
          <Text size="sm" fw={500} truncate>
            {name}
          </Text>
        )}
        <Group gap={4} wrap="nowrap" style={{ flex: 'none' }}>
          {failure && (
            <Text size="xs" c="red" mr={6}>
              It failed: {failure}
            </Text>
          )}
          {model && signal && (
            <>
              {note && hasPlot && !region && (
                <Text size="xs" c="dimmed" mr={6}>
                  {note}
                </Text>
              )}
              {!!repetitionTime && (
                <SegmentedControl
                  size="xs"
                  mr={6}
                  value={selected}
                  onChange={(value) => change({ plot: value as PlotName })}
                  data={Object.entries(plotLabels).map(([value, label]) => ({
                    value,
                    label
                  }))}
                />
              )}
              {onRegion && (
                <PlaceMenu
                  name={placeName}
                  regions={regions}
                  selected={region?.id}
                  onSelect={onRegion}
                  method={method}
                  onMethod={(method) => change({ method })}
                />
              )}
              <PlotMenu
                conditions={conditions}
                onMove={(from, to) =>
                  change({ order: moveCondition(order, conditions, from, to) })
                }
                hidden={hidden}
                onHide={(hidden) => change({ hidden })}
                showLegend={showLegend}
                onLegend={(shown) =>
                  change({ legends: { ...legends, [selected]: shown } })
                }
                isEmpty={!hasPlot}
                onCopyPlot={() => run(copyPlot(plotRef.current!))}
                onCopyLegend={() => run(copyPlot(legendRef.current!))}
              />
              <Tooltip label="Download this plot">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  disabled={!hasPlot}
                  onClick={() =>
                    run(
                      savePlot(
                        plotRef.current!,
                        [name, placeName, plotLabels[selected]]
                          .filter(Boolean)
                          .join(' ')
                      )
                    )
                  }
                  aria-label="Download this plot"
                >
                  <IconDownload size={18} />
                </ActionIcon>
              </Tooltip>
            </>
          )}
          {onClose && <CloseButton onClick={onClose} aria-label="Close" />}
        </Group>
      </Group>
      {model && hasPlot ? (
        <Box
          flex={1}
          mih={0}
          px="xs"
          pb={6}
          display="flex"
          style={{ flexDirection: 'column' }}
        >
          {values && repetitionTime ? (
            <TimeCoursePlot
              {...plotProps}
              values={values}
              repetitionTime={repetitionTime}
              trials={(model.trials ?? []).filter(isShown)}
            />
          ) : (
            <BarPlot
              {...plotProps}
              responses={conditions.flatMap((condition) =>
                responses!.filter(
                  (response) =>
                    response.condition === condition && isShown(response)
                )
              )}
              showNames={!showLegend}
            />
          )}
          {showLegend && (
            <Legend
              svgRef={legendRef}
              conditions={conditions.filter((condition) =>
                isShown({ condition })
              )}
              getConditionColor={plotProps.getConditionColor}
              opacity={selected === 'timeCourse' ? trialOpacity : 1}
            />
          )}
        </Box>
      ) : (
        <Center flex={1} px="md" ta="center">
          {error ? (
            <Text size="sm" c="red">
              This file cannot be read: {error.message}
            </Text>
          ) : signal ? (
            <Text size="sm" c="dimmed">
              {region
                ? regionData?.render.atlas
                  ? 'The model has no data in the area at the crosshair'
                  : 'The model has no data in this region'
                : 'The model has no data at the crosshair'}
            </Text>
          ) : (
            <LoadingStatus images={[data]} />
          )}
        </Center>
      )}
    </Box>
  )
}
