import type { ColorOptions, MapOptions } from '@brainshow/data'
import { Box, Button, Group, NumberInput, Stack, Tooltip } from '@mantine/core'
import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef
} from 'react'
import { getColorAt, getGradient } from './colormaps'
import { getAutoRange, getStep, type Histogram } from './histogram'
import { classes, Styles } from './styles'

/** The color map of any image, and the rest of the options of maps */
export type ColorBarOptions = ColorOptions &
  Partial<Omit<MapOptions, keyof ColorOptions>>

/** Some of the options of an image, changed by the controls */
export type ColorBarChange = (changes: Partial<MapOptions>) => void

export type ColorBarProps = {
  options: ColorBarOptions
  onChange: ColorBarChange
  /** Of the values of the image */
  histogram: Histogram
  /** A threshold on the values, that can be dragged, if the options have one */
  withThreshold?: boolean
  /** Otherwise, what other controls hide */
  hiddenBelow?: number
}

type DragMode = 'min' | 'max' | 'move' | 'threshold'

/** The range of the color map: that of the values, if not given */
export const getRange = (
  options: ColorOptions,
  histogram: Histogram
): readonly [number, number] => options.range ?? [histogram.min, histogram.max]

/**
 * The histogram of the values of an image, and the color bar over the range
 * that the colors cover. The ends of the bar change the minimum and the
 * maximum; the bar itself moves the range.
 */
export const ColorBar = ({
  options,
  onChange,
  histogram,
  withThreshold = true,
  hiddenBelow
}: ColorBarProps) => {
  const thresholds = withThreshold ? options.threshold : undefined
  const valueThreshold = thresholds?.heightThreshold
  const track = useRef<HTMLDivElement>(null)
  const colormap = options.colormap
  /** A flat opacity; the gradient is drawn otherwise */
  const alphaGradient = options.alphaGradient ?? false
  const opacity = alphaGradient ? 1 : (options.opacity ?? 1)
  const range = getRange(options, histogram)
  const [min, max] = range
  const lo = Math.min(histogram.min, min)
  const hi = Math.max(histogram.max, max)
  const step = getStep(hi - lo)
  const toPercent = (value: number) => ((value - lo) / (hi - lo)) * 100
  /** Without meaningless digits; the smallest thresholds only hide zeros */
  const toShown = (value: number) =>
    Math.abs(value) < step * 1e-6 ? 0 : Number(value.toPrecision(6))
  const setRange = (a: number, b: number) =>
    onChange({ range: [roundTo(a, step), roundTo(b, step)] })
  const changeThreshold = (heightThreshold: number | undefined) =>
    onChange({ threshold: { ...thresholds, heightThreshold } })
  /** Where the threshold is drawn: at the lowest end, if there is none */
  const threshold = Math.max(valueThreshold ?? lo, lo)
  const firstShown = withThreshold ? valueThreshold : hiddenBelow
  const setThreshold = (value: number) => {
    const rounded = roundTo(Math.min(Math.max(value, lo), hi), step)
    changeThreshold(rounded <= histogram.min ? undefined : rounded)
  }

  const startDrag = (mode: DragMode) => (event: ReactPointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget as HTMLElement
    target.setPointerCapture(event.pointerId)
    const perPixel = (hi - lo) / track.current!.getBoundingClientRect().width
    const startX = event.clientX
    let moved = false
    const onMove = (move: PointerEvent) => {
      const dx = move.clientX - startX
      if (Math.abs(dx) > 2) moved = true
      if (!moved) return
      const delta = dx * perPixel
      if (mode === 'min') setRange(Math.min(min + delta, max - step), max)
      else if (mode === 'max') setRange(min, Math.max(max + delta, min + step))
      else if (mode === 'threshold') setThreshold(threshold + delta)
      else setRange(min + delta, max + delta)
    }
    const onUp = () => {
      target.removeEventListener('pointermove', onMove)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
    }
    target.addEventListener('pointermove', onMove)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
  }

  /** Arrows move an end by one step, or by ten with Shift */
  const onKeyDown = (mode: DragMode) => (event: KeyboardEvent) => {
    const sign =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0
    if (!sign) return
    event.preventDefault()
    const delta = sign * step * (event.shiftKey ? 10 : 1)
    if (mode === 'min') setRange(Math.min(min + delta, max - step), max)
    else if (mode === 'threshold') setThreshold(threshold + delta)
    else setRange(min, Math.max(max + delta, min + step))
  }

  const end = (value: number, i: 0 | 1) => (
    <NumberInput
      size="xs"
      variant="unstyled"
      w={56}
      hideControls
      value={toShown(value)}
      onChange={(v) => {
        const changed = [...range] as [number, number]
        changed[i] = Number(v) || 0
        onChange({ range: changed })
      }}
      styles={{ input: { textAlign: i === 0 ? 'right' : 'left' } }}
      aria-label={i === 0 ? 'Minimum' : 'Maximum'}
    />
  )
  const last = getColorAt(colormap, 1)
  const left = toPercent(min)
  const right = toPercent(max)
  return (
    <Stack gap={2}>
      <Styles />
      <Group gap={6} wrap="nowrap" align="flex-end">
        <Box w={56} ta="right">
          <Tooltip label="Leave out the 1% lowest and highest values">
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => setRange(...getAutoRange(histogram))}
            >
              Auto
            </Button>
          </Tooltip>
        </Box>
        <Box className={classes.plot}>
          <HistogramPlot
            histogram={histogram}
            colormap={colormap}
            range={range}
            threshold={firstShown}
            alphaGradient={alphaGradient}
            opacity={opacity}
            toPercent={toPercent}
          />
          {thresholds && (
            <Tooltip
              label={
                valueThreshold === undefined
                  ? 'Drag to hide the lower values'
                  : valueThreshold > 0 && toShown(valueThreshold) === 0
                    ? 'Zeros are hidden'
                    : `Hidden below ${toShown(valueThreshold)}`
              }
              position="top"
            >
              <Box
                className={classes.threshold}
                style={{ left: `${toPercent(threshold)}%` }}
                data-active={valueThreshold !== undefined || undefined}
                onPointerDown={startDrag('threshold')}
                onKeyDown={onKeyDown('threshold')}
                onDoubleClick={() => changeThreshold(undefined)}
                tabIndex={0}
                role="slider"
                aria-label="Threshold"
                aria-valuenow={threshold}
                aria-valuemin={lo}
                aria-valuemax={hi}
              />
            </Tooltip>
          )}
        </Box>
        <Box w={56} />
      </Group>
      <Group gap={6} wrap="nowrap">
        {end(min, 0)}
        <Box ref={track} className={classes.track}>
          <Box
            className={classes.outside}
            style={{ left: `${right}%`, right: 0, background: last, opacity }}
          />
          <Box
            className={classes.hiddenValues}
            style={{
              left: 0,
              width: `${toPercent(Math.min(Math.max(firstShown ?? lo, min), hi))}%`
            }}
          />
          <Box
            className={classes.segment}
            style={{
              left: `${left}%`,
              width: `${right - left}%`,
              background: getGradient(colormap),
              opacity
            }}
            onPointerDown={startDrag('move')}
            onClick={(event) => event.stopPropagation()}
            aria-label="Drag to move the range"
          >
            {alphaGradient && <Box className={classes.alphaFade} />}
          </Box>
          {(['min', 'max'] as const).map((mode) => (
            <Box
              key={mode}
              className={classes.edge}
              style={{ left: `${mode === 'min' ? left : right}%` }}
              onPointerDown={startDrag(mode)}
              onClick={(event) => event.stopPropagation()}
              onKeyDown={onKeyDown(mode)}
              tabIndex={0}
              role="slider"
              aria-label={mode === 'min' ? 'Minimum' : 'Maximum'}
              aria-valuenow={mode === 'min' ? min : max}
              aria-valuemin={lo}
              aria-valuemax={hi}
            />
          ))}
        </Box>
        {end(max, 1)}
      </Group>
      {valueThreshold !== undefined && (
        <Group gap={6} wrap="nowrap">
          <Box w={56} />
          <Box className={classes.thresholdValue}>
            <NumberInput
              size="xs"
              variant="unstyled"
              w={56}
              hideControls
              value={toShown(valueThreshold)}
              onChange={(value) =>
                changeThreshold(value === '' ? undefined : Number(value))
              }
              style={{ left: `${toPercent(threshold)}%` }}
              styles={{
                input: {
                  textAlign: 'center',
                  color: 'var(--mantine-color-cyan-4)'
                }
              }}
              aria-label="Threshold"
            />
          </Box>
          <Box w={56} />
        </Group>
      )}
    </Stack>
  )
}

const roundTo = (value: number, step: number) => {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)))
  return Number((Math.round(value / step) * step).toFixed(decimals))
}

type HistogramPlotProps = {
  histogram: Histogram
  colormap: string
  range: readonly [number, number]
  threshold?: number
  /** Opacity grows from the minimum to the maximum */
  alphaGradient: boolean
  /** Of all the values, unless there is a gradient */
  opacity: number
  toPercent: (value: number) => number
}

/**
 * Each bin has the color of its values, and those beyond the maximum the
 * color of the maximum. The values below the minimum or the threshold are
 * hidden, so their bins are faint.
 */
const HistogramPlot = ({
  histogram,
  colormap,
  range: [min, max],
  threshold = Number.NEGATIVE_INFINITY,
  alphaGradient,
  opacity,
  toPercent
}: HistogramPlotProps) => {
  const hiddenBelow = Math.max(threshold, min)
  const { counts } = histogram
  const width = (histogram.max - histogram.min) / counts.length
  // A peak much higher than the others, such as the background, is cut
  const [highest = 1, second = 1] = [...counts].sort((a, b) => b - a)
  const top = highest > 3 * second ? second * 1.15 : highest
  return (
    <svg
      className={classes.histogram}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      role="img"
      aria-label="Histogram of the values"
    >
      {counts.map((count, i) => {
        const value = histogram.min + (i + 0.5) * width
        const x = toPercent(histogram.min + i * width)
        const height = Math.min(count / top, 1) * 100
        const t = Math.min(Math.max((value - min) / (max - min), 0), 1)
        return (
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: bins never move
            key={i}
            x={x}
            y={100 - height}
            width={toPercent(histogram.min + (i + 1) * width) - x + 0.05}
            height={height}
            fill={
              value < hiddenBelow
                ? 'var(--mantine-color-dark-3)'
                : getColorAt(colormap, t)
            }
            opacity={
              value < hiddenBelow
                ? 0.35
                : alphaGradient
                  ? // Barely visible at the minimum, rather than invisible
                    0.1 + 0.85 * t
                  : Math.max(0.95 * opacity, 0.1)
            }
          />
        )
      })}
      {[min, max].map((value) => (
        <line
          key={value}
          x1={toPercent(value)}
          x2={toPercent(value)}
          y1={0}
          y2={100}
          className={classes.limit}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  )
}
