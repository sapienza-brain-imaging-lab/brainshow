# @brainshow/view

React components that show brain volumes, surfaces and the maps overlaid on them,
based on [NiiVue](https://niivue.com). Images are loaded, and their options are kept, by
[@brainshow/data](../data).

## Usage

```tsx
import { BrainshowPanel, BrainViewMode } from '@brainshow/view'
import {
  cifti2Plugin,
  createBrainshowClient,
  giftiPlugin,
  niftiPlugin
} from '@brainshow/data'
import { BrainshowProvider } from '@brainshow/data/react'

const client = createBrainshowClient({
  baseUrl: '/files',
  plugins: [niftiPlugin, cifti2Plugin, giftiPlugin]
})

// Outside of the component, or in useMemo: a new object is a new image
const volume = client.openImage({ url: '/T1w.nii.gz' })
const map = client.openImage({
  url: '/zstat.nii.gz',
  render: {
    layer: 'overlay',
    colormap: 'warm',
    threshold: { heightThreshold: 3 }
  }
})
const mesh = client.openMesh({ url: '/lh.surf.gii', hemisphere: 'L' })

export const Viewer = () => (
  <BrainshowProvider client={client}>
    <BrainshowPanel
      images={[volume, map]}
      meshes={[mesh]}
      view={BrainViewMode.Orthogonal}
      height="500px"
    />
  </BrainshowProvider>
)
```

Viewers draw each image in its [layer](../data/README.md#layers), when it is known,
as load hooks can change it: the first background, then the overlays, then the regions. In
each layer, the last images are on top.

Slices are in the [space](../data/README.md#spaces-and-topologies) of the first
background, and only show what can be placed there; the same is true for surfaces and their
topology. The prop `fiducials` is for the midthickness surfaces that tell how to go from one
to the other: they are loaded, but not shown. With them, volumes are also drawn on the
surfaces, surface maps also in the slices, and a click is found in all the spaces that they
know. The surfaces that are shown already know their own coordinates, but these ones
prevail: a subject can be shown on the flat surface of a template.

Where no image is shown, surfaces are white, or have the `meshColor` of the view; with
`vividMeshes`, shadows darken bright colors less.

A click moves the crosshair. Dragging turns slices and flat surfaces around the line of
sight, and the other surfaces in 3D, or around the line of sight with Shift. With Alt, it
moves both slices and surfaces. The cursor tells what a drag does.

If there is an `onSelect`, a click with Ctrl, or Cmd on a Mac, calls it with the position
instead of moving the crosshair. `extend` and `part` tell whether Shift and Alt were also
pressed. What to select is up to the app.

The wheel moves through the slices, and zooms surfaces. With Alt, Shift, Ctrl or Cmd, or by
pinching a trackpad, it also zooms slices, around the pointer. Below the original size,
slices stay at the center of their tiles.

`panel.rest`, from `useBrainshowPanel()`, tells where the mouse stops, and
`panel.getValues()` what an image has there, even if it is not shown.

On touch screens, a finger moves the crosshair of the slices and turns surfaces, and two
fingers do the same as the wheel. NiiVue has no other gestures or keys here: all of them are
in `GestureController`.

`panel`, from `useBrainshowPanel()`, reads and changes the same things: `camera` is the point
of view, `sliceRolls` has the rotations of the slices, in degrees, `zoom.meshes` and
`zoom.slices` are the zoom and the position. Their `callback` tells when the user does it.
`resetZoom()` goes back to the original size and position.

## Components and hooks

- `BrainshowPanel` draws what it is given: images, surfaces and the position of the crosshair,
  that `setLocation` changes. `useSharedPosition()` gives it that of the nearest
  `PositionContext` of [@brainshow/data](../data/README.md#shared-values), as in
  `<BrainshowPanel images={images} {...useSharedPosition()} />`: those with the same one show
  the same point. With `hover`, it also tells what is under the mouse, in `HoverContext`.
- `Brainshow` instead reads everything from the nearest contexts: the images that are shown,
  the surfaces of the current type, among those of the catalog, the position, the rotation
  and the zoom. It changes them when the user moves something. When the mouse is still, a
  tooltip lists the overlays and the regions, also the hidden ones, with their values or
  labels at that point: not those that have none, or that are below the threshold there. It
  only needs a `view`, and a `CatalogProvider` around it.
- `CameraContext`, `SurfaceZoomContext`, `SliceRollsContext` and `SliceZoomContext` are the
  rotations and the zooms that these views share.
- `useBrainValue()` is the value, with its label, of an image at the current point.
- `useHighlightedRegion()` finds the region of an atlas at the current point, and
  highlights it. `useAtlasOptions()` changes the options of atlases until the component
  is removed.
- `SurfaceCamera`, inside a `BrainshowPanel`, turns the surface to show a region, whose direction is
  given by `useRegionDirection()`. `ZoomReset` goes back to the original zoom.
- `useSelection()` gives a function that copies the cluster at a position, or its basin, from
  the first visible overlay into a region that can be changed, and has its name. It changes
  the region of the nearest `ActiveRegionContext`, or makes another one, and gives its ID to
  the optional `onSelected`, with the position and the overlay.
- `useNamingAtlases()` tells which atlas names the places of an image, and changes it: that of
  the nearest `NamingAtlasContext` or, until the user chooses it, that of the catalog.
- `useBrainshowPanel()` controls the viewer, from a component inside it.

### Saving and sharing what is shown

What is shown, and how, is in the stores of the contexts: images, type of surface, position,
viewpoint and zoom. `createStores()` makes them from their values, `getValues()` reads them,
and `StoresProvider` gives all of them to the components inside it.

- `saveValues()` turns their values into JSON, and `restoreValues()` finds the images again
  in a catalog. `encodeText()` and `decodeText()` are for addresses; as anybody can write
  one, `areSavedValues()` checks what has been read.
- `moveValues()` finds the images with the same names, or the same files, in another
  catalog, e.g. of another subject, and gives them the same options. It also tells what is
  missing there.
- `WindowSync` shares the position and the regions with the other windows of the same
  browser: `<WindowSync links={{ location: true, regions: true }} onPeers={setPeers} />`.

Regions that were selected with `useSelection()` have no file: they are neither saved nor
shared.

## @brainshow/view/ui

Components made with [Mantine](https://mantine.dev), which is only required by them
(`@mantine/core` and `@mantine/hooks`). They must be inside `MantineProvider`, and the
app must import `@mantine/core/styles.css`.

```tsx
import { LabelList } from '@brainshow/view/ui'

<LabelList image={atlas} />
```

`LabelList` shows the labels of an image, such as an atlas, with their colors, and
allows choosing the visible ones. It does not load the image: a viewer in the same
page must show it. "Only" also moves the viewers to the label: they must have the
same `PositionContext`.

`LoadingStatus` shows how much of some images and meshes has been downloaded, as in
`<BrainshowPanel placeholder={<LoadingStatus images={images} />} ... />`. It does not load
them either.

`FrameSelector` chooses the frame of a time series, or plays all of them as a movie. If a
frame takes too long, the next one waits for it. It shows nothing if the image has only one
frame. `ImagePanel` has it for all the images, except atlases.

`BrainView` is a `Brainshow` with a caption and a menu, to choose the images, the type of
surface, the slice and the viewpoint, and to copy or save what is shown:

```tsx
const [view, setView] = useState<ViewShape>({ kind: 'slice', orientation: 'axial' })

<CatalogProvider catalog={catalog}>
  <BrainView view={view} onChange={setView} />
</CatalogProvider>
```

`menuItems` adds other items, also in a `SubMenu`, and `onSelect` is for clicks with Ctrl or Cmd: it can be what
`useSelection()` gives. Views share what they show, unless some have their own providers.

`Sidebar` has the controls of all that the nearest contexts tell to show. Its parts can also be
used one by one: `LayerSection` for the volume or for the surface, `ImageList` for the overlays
or for the regions, and `ImageSettings` for a single image. Their `renderThreshold` can give
other controls to some images, instead of the threshold on the values, as those of
[@brainshow/spm](../spm/README.md#brainshowspmui).

`ImageTables` shows the tables of some images, or anything else about them, with tabs if they
are many. Each one is given by its `render`, with the position, the atlas that names the
places, and what to do when a row is chosen.

`SortableList` has items that can be dragged, each one in a `SortableItem`, as those of
`ImageList`.

`saveFile()` asks where to save some content or, in the browsers that cannot, downloads it. `useFileSaver()` does it for what `image.export()` and
`region.export()` give.

## Development

```bash
pnpm dev            # builds again after each change
pnpm check-types
pnpm test
```

To see the changes, use one of the [apps](../../apps).
