import type { BrainImage, BrainImageData } from '@brainshow/data'
import { useCachedResult } from '@brainshow/data/react'
import {
  ActionIcon,
  Group,
  NativeSelect,
  NumberInput,
  Slider,
  Stack,
  Text,
  Tooltip
} from '@mantine/core'
import {
  IconPlayerPauseFilled,
  IconPlayerPlayFilled,
  IconPlayerSkipBackFilled,
  IconRepeat
} from '@tabler/icons-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

export type FrameSelectorProps = {
  /** It must be shown elsewhere */
  image: BrainImage
}

/** Chooses which frame of a time series is shown, also one after the other */
export const FrameSelector = ({ image }: FrameSelectorProps) => {
  const data = useCachedResult(image)
  return data && data.numFrames > 1 ? <FrameControls data={data} /> : null
}

/** Frames per second */
const speeds = [1, 2, 5, 10, 20]

const FrameControls = ({ data }: { data: BrainImageData }) => {
  const { numFrames, file } = data
  const [speed, setSpeed] = useState(5)
  const [loop, setLoop] = useState(false)
  const { shown, choose, isPlaying, toggle } = useFrames(data, speed, loop)
  const interval = Number(file.metadata.RepetitionTime)
  return (
    <Stack gap={4}>
      <Group gap={4} wrap="nowrap">
        <Tool label="First frame" onClick={() => choose(0)}>
          <IconPlayerSkipBackFilled size={14} />
        </Tool>
        <Tool label={isPlaying ? 'Pause' : 'Play'} onClick={toggle}>
          {isPlaying ? (
            <IconPlayerPauseFilled size={14} />
          ) : (
            <IconPlayerPlayFilled size={14} />
          )}
        </Tool>
        <Tool label="Loop" pressed={loop} onClick={() => setLoop(!loop)}>
          <IconRepeat size={14} />
        </Tool>
        <Slider
          flex={1}
          mx={6}
          size="sm"
          min={0}
          max={numFrames - 1}
          label={(value) => value + 1}
          value={shown}
          onChange={choose}
          thumbLabel="Frame"
        />
      </Group>
      <Group gap={6} wrap="nowrap">
        <NumberInput
          size="xs"
          w={56}
          hideControls
          allowDecimal={false}
          min={1}
          max={numFrames}
          value={shown + 1}
          onChange={(value) => {
            const next = Number(value) - 1
            if (value !== '' && next >= 0 && next < numFrames) choose(next)
          }}
          aria-label="Frame number"
        />
        <Text size="xs" c="dimmed" flex={1}>
          / {numFrames}
          {interval > 0 && ` \u00b7 ${(shown * interval).toFixed(1)} s`}
        </Text>
        <NativeSelect
          size="xs"
          data={speeds.map((value) => ({
            value: String(value),
            label: `${value} fps`
          }))}
          value={String(speed)}
          onChange={({ currentTarget }) =>
            setSpeed(Number(currentTarget.value))
          }
          aria-label="Frames per second"
        />
      </Group>
    </Stack>
  )
}

/** The frame that is chosen, by the user or by the movie */
function useFrames(
  { frame, numFrames, setFrame }: BrainImageData,
  speed: number,
  loop: boolean
) {
  const isLast = frame === numFrames - 1
  const [isPlaying, setIsPlaying] = useState(false)
  /** By the user, until it is shown */
  const [chosen, setChosen] = useState<number>()
  if (chosen === frame) setChosen(undefined)
  /** After each choice, the movie starts again from there */
  const [numChoices, setNumChoices] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** When the movie asked for its last frame */
  const lastTime = useRef(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: see numChoices
  useEffect(() => {
    if (!isPlaying || chosen !== undefined) return
    if (isLast && !loop) {
      setIsPlaying(false)
      return
    }
    // If a frame takes longer than this to be shown, the next one waits for it
    const elapsed = performance.now() - lastTime.current
    timer.current = setTimeout(
      () => {
        lastTime.current = performance.now()
        setFrame(isLast ? 0 : frame + 1)
      },
      Math.max(0, 1000 / speed - elapsed)
    )
    return () => clearTimeout(timer.current)
  }, [isPlaying, chosen, numChoices, frame, isLast, setFrame, speed, loop])

  const choose = (value: number) => {
    clearTimeout(timer.current)
    setChosen(value)
    setNumChoices((count) => count + 1)
    setFrame(value)
  }
  const toggle = () => {
    // From the end, again from the start
    if (!isPlaying && isLast) choose(0)
    setIsPlaying(!isPlaying)
  }
  return { shown: chosen ?? frame, choose, isPlaying, toggle }
}

type ToolProps = {
  label: string
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}

const Tool = ({ label, pressed, onClick, children }: ToolProps) => (
  <Tooltip label={label}>
    <ActionIcon
      size="sm"
      variant={pressed ? 'light' : 'subtle'}
      color={pressed ? 'blue' : 'gray'}
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
    >
      {children}
    </ActionIcon>
  </Tooltip>
)
