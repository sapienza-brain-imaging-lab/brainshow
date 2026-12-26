import type { BrainImage, BrainPosition } from '@brainshow/data'
import { HoverContext, PositionContext, useShared } from '@brainshow/data/react'
import { useMemo } from 'react'

export type UseBrainValueProps = {
  image?: BrainImage
  /** Instead of that of the context */
  location?: BrainPosition
  /** Follows the pointer, rather than clicks */
  useHover?: boolean
}

export function useBrainValue({
  image,
  location,
  useHover
}: UseBrainValueProps) {
  const [shared] = useShared(useHover ? HoverContext : PositionContext)
  const position = location ?? shared
  return useMemo(
    () => (position ? image?.getValueAt(position) : undefined),
    [image, position]
  )
}
