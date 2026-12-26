import { Divider, ScrollArea, Stack } from '@mantine/core'
import { ImageList } from './ImageList'
import type { ImageSettingsOptions } from './ImageSettings'
import { LayerSection } from './LayerSection'

/** All that the nearest contexts tell to show, and how to change it */
export const Sidebar = (options: ImageSettingsOptions) => (
  <ScrollArea h="100%" type="auto" offsetScrollbars>
    <Stack gap="md" p="md">
      <LayerSection title="Volume" kind="volume" />
      <Divider />
      <LayerSection title="Surface" kind="surface" />
      <Divider />
      {/* Maps, whose colors add up */}
      <ImageList title="Overlays" list="overlays" {...options} />
      <Divider />
      {/* Maps and atlases, which cover the overlays */}
      <ImageList title="Regions" list="regions" {...options} />
    </Stack>
  </ScrollArea>
)
