import { useRecord } from '@brainshow/bids/client'
import type { ImageSource } from '@brainshow/data'
import type { GlmContents } from '@brainshow/glm/client'
import { SignalPanel, type SignalPanelProps } from '@brainshow/spm/ui'
import { useMemo } from 'react'
import { createSignalModel } from './model'

type ModelSignalProps = Omit<
  SignalPanelProps,
  'data' | 'name' | 'model' | 'error' | 'note'
> & { source: ImageSource }

/** The signal of a statistical model of the server */
export const ModelSignal = ({ source, ...props }: ModelSignalProps) => {
  const { data, error } = useRecord('bids/results', source.id)
  const glm = data?.contents as GlmContents | undefined
  const model = useMemo(() => glm && createSignalModel(glm), [glm])
  return (
    <SignalPanel
      {...props}
      data={source.image}
      name={source.name}
      model={model}
      error={error ?? undefined}
      // Unlike those of the maps; only subjects have this information
      note={glm?.info && 'Unsmoothed data'}
    />
  )
}
