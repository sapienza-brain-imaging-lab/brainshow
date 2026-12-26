import type { ShownImage } from '@brainshow/data'
import { useFileSaver } from '@brainshow/view/ui'
import { describeThreshold, getThresholdTypes, isContrast } from '#/types'
import { SpmControls, type SpmControlsProps } from './SpmControls'

export type SpmImageControlsProps = Omit<
  SpmControlsProps,
  'types' | 'onSave' | 'isSaving'
> & { item: ShownImage }

/**
 * The SpmControls of an image: only with the probabilities that can be computed
 * for its contrast, and with a button that saves the map with its thresholds
 */
export const SpmImageControls = ({
  item: { name, image },
  ...controls
}: SpmImageControlsProps) => {
  const { metadata } = image.file
  const contrast = isContrast(metadata) ? metadata : undefined
  const { save, isSaving, error } = useFileSaver()
  const onSave = () => {
    const suffix = contrast && describeThreshold(controls.threshold, contrast)
    save(() => image.export(), [name, suffix].filter(Boolean).join(' '))
  }
  return (
    <>
      <SpmControls
        {...controls}
        types={contrast && getThresholdTypes(contrast)}
        onSave={onSave}
        isSaving={isSaving}
      />
      {error}
    </>
  )
}
