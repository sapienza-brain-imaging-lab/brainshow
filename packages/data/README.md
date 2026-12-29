# @brainshow/data

Loads brain images and surfaces from a server, and keeps their data and options:
volumes, maps, labels, statistical thresholds and clusters. It draws nothing: the
viewers are in [@brainshow/view](../view).

## Usage

```ts
import {
  createBrainshowClient,
  getPointPosition,
  niftiPlugin
} from '@brainshow/data'

const client = createBrainshowClient({
  baseUrl: '/files',
  plugins: [niftiPlugin]
})

const image = client.openImage({
  url: '/zstat.nii.gz',
  space: 'MNI152NLin6Asym',
  render: { layer: 'overlay', threshold: { heightThreshold: 3 } }
})
const { volume } = await image.load()
volume?.clusterization?.size // number of voxels of each cluster
image.getValueAt(getPointPosition('MNI152NLin6Asym', [42, -20, 12]))?.value
```

## Client

`createBrainshowClient()` gives a client, which downloads the files, and keeps in memory
the images and meshes that it has loaded. Two clients share nothing.

| Option | |
| --- | --- |
| `plugins` | the formats that it can read; the first ones are tried first |
| `imageLoadHooks` | called when an image has been loaded: see below |
| `baseUrl` | added before the address of each file |
| `headers` | sent with each request; the object is read each time, so it can be changed |

Plugins and hooks cannot be added later: images that are already loaded would not follow
them. The code of a large plugin can still be loaded when needed, with an `import()` in
the function that reads the file.

## Files

| Format | Extension | Plugin |
| --- | --- | --- |
| NIfTI | `.nii` | `niftiPlugin` |
| CIFTI-2 | `.nii` with a prefix, e.g. `.dscalar.nii`, `.dlabel.nii` | `cifti2Plugin` |
| GIFTI surfaces | `.surf.gii` | `giftiPlugin` |
| GIFTI maps | other `.gii`, e.g. `.func.gii`, `.label.gii` | `giftiPlugin` |

All can be compressed (`.gz`). The format depends on the extension, taken from the
URL or, if this does not contain it, from `name`.

Options of `client.openImage()`, besides `url` and `name`:

| Option | |
| --- | --- |
| `additionalUrl` | for NIfTI images of labels: a table (TSV) with columns `index`, `name` and, optionally, `color` |
| `rightUrl` | for maps on surfaces with a file for each hemisphere, such as GIFTI ones: that of the right one, while `url` is the left one. They become a single image, with the same options, thresholds and colors |
| `metadataUrl` | JSON file with the metadata |
| `space` | what its coordinates in mm refer to: see [Spaces and topologies](#spaces-and-topologies) |
| `topology` | what its vertices correspond to |
| `properties` | any properties that the app may need |
| `render` | how the image is shown at first: its `layer`, with any of its options; see below |
| `frame` | the first one to be shown |
| `discrete` | values are labels, even if their names are not known |

`client.openMesh()` has `space` and `topology` too, and also `hemisphere`, `type`, e.g.
`midthickness`, and `inflated`, to compute the inflated surface; its `additionalUrl` is the fiducial surface, which gives the coordinates of the vertices.

Other formats can be added with other plugins. `openImage` and `openMesh` get a file, and
give the function that reads it, if they can:

```ts
const myPlugin: BrainshowPlugin = {
  name: 'my format',
  openImage: ({ extension, url }) =>
    extension === 'my'
      ? async (options, { loadFile }) => parse(await loadFile(url))
      : undefined
}
```

## Spaces and topologies

A point of the brain can be told in two ways, which are not the same thing and have
different names here:

- **three coordinates in mm**, in volumes and on some surfaces. They only make sense
  together with the `space` they refer to: a template, such as `MNI152NLin6Asym`, or the
  anatomy of a subject;
- **a vertex**, i.e. its number in one of the hemispheres, on surfaces and on the maps
  defined on them. It only makes sense together with the `topology` of the surface: which
  vertices there are, and what each of them corresponds to. It is `fsLR-32k` for the
  surfaces with that standard mesh, whoever the subject is, or the name of the subject for
  those created by FreeSurfer.

Both are strings chosen by the app, without any convention: here, they are only compared.
Things with different strings have nothing in common, even when the numbers look alike:

- the native spaces of two subjects are different spaces. The name of the subject may not
  be enough: the same person can be in two datasets, or have an anatomy for each session,
  and functional images that have not been aligned have a space of their own;
- all "MNI" templates are different spaces, some millimeters apart;
- the number of vertices is part of the topology: `fsLR-32k` is not `fsLR-164k`.

If a string is not given, it is empty: files without a space, or without a topology, are
assumed to have the same one.

### Fiducial surfaces

A surface is **fiducial** if it is where the cortex is: white, midthickness and pial. Its
vertices have both a number and coordinates, so it is the link between the two. Others,
such as inflated and flat ones, are only drawings: their coordinates mean nothing, but
each vertex has those of the same vertex in a fiducial surface with the same topology.

The same topology can have fiducial surfaces in several spaces. Those that fMRIPrep calls
`space-fsLR` have the topology `fsLR-32k` and the coordinates of the subject; after moving
their vertices to a template, the topology is the same, but the space is that of the
template. Through them, a vertex has coordinates in both spaces.

CIFTI files have both: the cortex has a topology, and the subcortical structures are voxels
in a space, which is `MNI152NLin6Asym` for fsLR.

`findSurface()` finds the surface of a `type`, e.g. `inflated`, among many: if this one is
missing, it is computed from the `midthickness` one. `getSurfaceTypes()` lists them.

### Positions

A `BrainPosition` is a point in all the ways in which it is known: `points`, in mm, by
space, and `vertices`, by topology. Whoever receives it uses what it understands and, if
there is nothing, ignores it: a position is never shown in the wrong place.

- `getPointPosition(space, point)` and `getVertexPosition(mesh, vertex)` create it;
- `completePosition(position, fiducials)` adds what some fiducial surfaces can tell. The
  coordinates of a vertex are exact. The other way round, a point has a vertex only if
  there is one within 2 mm;
- `image.getValueAt(position)` reads a value: at the vertex, if the image has a map on the
  surface and the vertex is known, otherwise in mm.

### What can be shown together

| Image | In slices | On a surface |
| --- | --- | --- |
| volume | with the same space | if there is a fiducial surface with the topology of the surface, in the space of the volume |
| surface map | if there is a fiducial surface with the topology of the map, in the space of the slices | with the same topology |

`canShowInSlices()` and `canShowOnSurface()` tell it even before loading the images, from
their space and topology, given the fiducial surfaces: an image without a topology is a
volume. `areLinked()` tells whether slices and surfaces can show the same points.

`getVolumeMaps()` and `getSurfaceMap()` apply these rules, and give the maps to be drawn:

- a volume is read at the vertices of the fiducial surface, better if midthickness. The
  values of maps are interpolated, those of atlases are the ones of the closest voxel;
- a surface map fills the voxels within 1.5 mm from the fiducial surface, which is about
  the thickness of the cortex, with the value of the closest vertex.

They are only for display: thresholds and clusters are those of the original image. With
the average surfaces of a group in place of those of the subject the result is less
precise, as it is for any average.

Often there is a version of an image for each geometry, as for the atlases of FreeSurfer.
The option `bothGeometries: false` shows an image only where it is defined. Backgrounds are
always so.

### Catalogs

A `Catalog` has what an app chose to show together, in a space and with a topology: the
images, each with its name and its collection in the menus, and the surfaces.
`getImageMenu()` lists the backgrounds of slices, those of surfaces, or the maps: this depends
on the layer with which an image was opened, and on whether it has a topology. `locate()`
finds the vertex of a point, or the point of a vertex, on the fiducial surfaces of the catalog.

Some functions of the catalog are optional: `isNaming` tells which atlas gives the names of
the places, `getThreshold` with which threshold a map is shown at first, and `isListed` which
images are in the menus now, e.g. for a filter: the others remain, if they are already shown.

A map can have a `source`: the data from which it was computed, that an app can load.

`showImage()` makes a `ShownImage`, that can be hidden, and whose options are its own.

## Layers

Images are shown in three layers, each with its own options:

| Layer | Images | Options |
| --- | --- | --- |
| `background` | a volume, or a map on the surface | `colormap`, `range`, `brightness` |
| `overlay` | maps, added to what is below | `colormap`, `range`, `opacity`, `threshold`, `alphaGradient`, `bothGeometries` |
| `region` | maps, which cover what is below | the same as overlays, and `outline` |
| `region`, with `atlas: true` | atlases, which cover what is below | `opacity`, `outline`, `visibleLabels`, `brightness`, `highlight`, `bothGeometries` |

An image is an atlas if its values are labels, according to its contents, its table of
labels or its options; otherwise, it is a map. Atlases can only be regions. `atlas` is among
the options of all the layers: regions must always give it, in the others it is `false`.

How an image is shown at first is decided in this order, and each step can change what the
previous ones gave:

1. the app gives `render` to `openImage()`: a layer, with any of its options;
2. the plugin that reads the file receives it, and can return another `render`;
3. if nobody gives it, atlases are regions and maps are backgrounds; missing options have
   the values of `getDefaultRenderOptions(layer, atlas?)`;
4. load hooks can change the options, and move maps to another layer.

Showing an atlas as a map, a map as an atlas, or an atlas in another layer is an error,
whoever does it. After loading, only the other options can change, with
`setRenderOptions()`: `clone()` gives an image with its own options, which can be in another
layer, as in `clone({ layer: 'overlay' })`.

Time series (NIfTI, CIFTI-2 and GIFTI) are shown one frame at a time: the data of an image
have `numFrames`, the current `frame`, from 0, and `setFrame()`. A clone starts from the same
frame, or from that given as second argument. Without a `range`, colors can change with the
values of each frame: give one to compare them.

Options belong to the image, so they are the same in all the viewers. A file that is opened
again is the same image, and keeps the options that it has: asking for another layer is an
error, as it needs a clone.

The `highlight` of an atlas is a region with a color of its own, also shown if it is not
among the `visibleLabels`; the colors of the labels do not change.

A `threshold` has the lowest value that is shown (`heightThreshold`), and the size of the
smallest cluster (`extentThreshold`).

Two voxels are neighbors if they share a face or an edge (18 neighbors, as in SPM). In CIFTI
files, they must also be in the same structure: no cluster or basin crosses the border
between two of them.

## Regions made by the user

`getCluster()` gives the voxels or the vertices of the cluster at a point, if it survives
the thresholds. `getBasin()` only gives the part around one of its peaks, by watershed:
going uphill from each point leads to the peak of its basin. Basins have no borders between
them, so that together they are the whole cluster. Both can be copied into a region, which
has the grid of an image, and is only in memory:

```ts
const region = client.createRegion(map)
const value = map.getValueAt(position)
const cluster = value && getCluster(value)
if (cluster) region.add(cluster)
```

By default, each peak has its own basin. `getBasin()` can also be given some filters:
`minPeakDistance` (in mm, along the edges of surfaces), `minSize` (voxels or vertices),
`minDepth` (from the peak to the highest point on the way to another basin) and `minVolume`
(the sum of what is above that point). A basin whose peak is too close to a higher one is
joined to it, and then the others that do not pass to the adjacent one with the highest way.
`getClusters()` gives all the clusters of an image, from the one with the highest peak, with
their basins and the depth and volume of each. `findCluster()` tells which ones are at a
point, by their numbers. `getPlace()` tells where a voxel or a vertex is: its position, and
the name of its structure, from the file or from an atlas.

`region.image` is a map with the values that were copied, and NaN elsewhere, to be used like
the other images: it changes, with its clones, after `add()`, `remove()` and `replace()`. `isLike()` tells whether an image has
the same grid.

`getRegionElements(data, position)` gives the voxels and the vertices of what an image shows as
a region or, for an atlas, those of the area at the position. `getSeries()`, of the data of
another image with the same grid, gives their values in all its frames, if it is a CIFTI file:

```ts
const signals = getRegionElements(region.image.getData()!).flatMap(data.getSeries)
```

## Saving

`image.export()` and `region.export(name)` give an `ExportedFile`: its extension, and its content
as a promise.

- A map is saved without what its thresholds hide, which becomes NaN, or zero if the values
  are integers. The rest of the file is as it was, header included. Only the current frame
  of a time series is saved.
- A region has its values, and NaN outside: it is a CIFTI file (`dscalar.nii`), or a NIfTI one (`nii.gz`)
  if it only has voxels.

## Load hooks

A hook is called when a file and its metadata have been read, before computing thresholds
and colors. It can change the metadata, and the options of the image:

```ts
const addContrast: ImageLoadHook = async ({ file, render }) => {
  if (render.atlas) return
  const contrast = await findContrast(file.name)
  if (!contrast) return
  Object.assign(file.metadata, contrast)
  return { layer: 'overlay', threshold: { heightThreshold: 3 } }
}

createBrainshowClient({ plugins, imageLoadHooks: [addContrast] })
```

Options are always given together with their layer. If it is the current one, the other
options do not change; otherwise, they are the default ones of the new layer. Hooks find
the current options in `render`, all of them, and in `requested` only what was given to
`openImage()`. Hooks run once each time that a file is read: images that open it again share
the result.

A hook can also replace the `thresholder` of an image, which computes the thresholds of its
maps: the default one only compares the values. The hook of [@brainshow/spm](../spm)
does it for statistical maps, whose thresholds can be probabilities.

An image has up to three maps: the volume, and the surface of each hemisphere, if its mesh
has been added. They are loaded together, then all the height thresholds are applied, and
then the extent ones: a `thresholder` can consider several maps as a whole.

## Progress

`client.getProgress(images)` gives the `phase` (`waiting`, `downloading`, `processing`,
`done` or `error`) and the bytes `received`, out of a `total`, for images and meshes
together; `client.subscribeToProgress()` tells when they change. In React, use `useProgress()`.

Browsers do not tell the original size of files sent with `Content-Encoding: gzip`: the
server can give it in the header `X-Uncompressed-Size`, otherwise the `total` is missing.
Plugins must download their files with the `loadFile()` that they are given.

## @brainshow/data/react

Hooks for React, which is only required by them. They must be inside a provider, and
images and meshes must have been opened by its client:

```tsx
<BrainshowProvider client={client}>...</BrainshowProvider>
```

- `useBrainshowClient()` gives the client, to open images and meshes.
- `useImageData(image)` loads an image and gives its data and the functions to change
  its settings, such as `setRenderOptions()`. `useCachedResult(image)` is the same, for
  components that must not load it.
- `useImagesData()`, `useMeshesData()` do it for many images or meshes; `useQueries()`
  also gives the state of each one, and its error.
- `useProgress(images)` gives the progress above, without loading anything.

### Shared values

What many components show is in **contexts**: the nearest provider wins, and outside of any
provider the whole page shares it. `useShared()` reads a value and changes it, as
`useState()` does:

```tsx
const [position, setPosition] = useShared(PositionContext)
```

| Context | |
| --- | --- |
| `PositionContext`, `HoverContext` | the crosshair, and what is under the mouse: a `BrainPosition`, if any |
| `VolumeContext`, `SurfaceContext` | the backgrounds: a `ShownImage`, if any |
| `OverlaysContext`, `RegionsContext` | the maps on top of them |
| `SurfaceTypeContext` | such as `inflated` |

Around the components that must have a value of their own there is a provider:

```tsx
<SharedProvider context={PositionContext} initial={undefined}>...</SharedProvider>
```

A context contains a **store**, made by `createStore()`, with `get()`, `set()` and
`subscribe()`: an app can keep it, to save its value or to change it from outside of the
components, and give it with `<PositionContext value={store}>`. `useStore()` follows a store.

`CatalogProvider` gives a [catalog](#catalogs) to `useCatalog()`.

Files are kept in memory by a client of TanStack Query inside the `BrainshowClient`: no
`QueryClientProvider` is needed.

## Development

```bash
pnpm dev            # builds again after each change
pnpm check-types
pnpm test
```
