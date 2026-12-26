import { IconCheck } from '@tabler/icons-react'

/** Of the items of a menu, which are aligned also without it */
export const Check = ({ checked }: { checked: boolean }) => (
  <IconCheck size={14} visibility={checked ? 'visible' : 'hidden'} />
)
