# @brainshow/spm

The thresholds and the statistics of [SPM](https://www.fil.ion.ucl.ac.uk/spm/), for the
images of [@brainshow/data](../data): probabilities, corrected or not, of voxels,
peaks and clusters, based on the random field theory.

The results have been [compared](#comparison-with-spm) with those of SPM, for T and F
contrasts and for conjunctions.

## Usage

```ts
import { createBrainshowClient, niftiPlugin } from '@brainshow/data'
import { type SpmThreshold, spmHook } from '@brainshow/spm'

const client = createBrainshowClient({
  plugins: [niftiPlugin],
  imageLoadHooks: [spmHook]
})

const threshold: SpmThreshold = { heightThresholdP: 0.001, extentThresholdP: 0.05 }
const image = client.openImage({
  url: '/spmT_0001.nii',
  metadataUrl: '/spmT_0001.json',
  render: { layer: 'overlay', threshold }
})
```

`spmHook` only acts on the images whose metadata have a contrast (`Contrast`), that is, at
least `Distribution` (`T` or `F`) and `DegreesOfFreedom`, except for atlases:

- those that would be backgrounds are overlays, while regions remain so;
- their thresholds can be an `SpmThreshold`: if both a value and a probability are given,
  the strictest one is used;
- their maps have `stats()`, the tables of peaks and clusters (`Spm`).

Other hooks that add the contrast to the metadata must come before it.

What can be computed depends on the fields of the contrast:

| Fields | Thresholds | In `stats()` |
| --- | --- | --- |
| `Distribution`, `DegreesOfFreedom` | height: `unc`, `FDR` | peaks: `pUnc`, `pFdr`, `Z` |
| and `ReselCounts` | height: `FWE` | peaks: `pFwe`, `pTopoFdr` |
| and `Smoothness` (FWHM, in voxels) | extent: all | clusters: all |

As in SPM, the clusters of conjunctions have no `FDR`.

An image can have both a volume and surfaces, as `.dscalar.nii` files do. `ReselCounts` and
`Smoothness` are then different: instead of an array, each is
`{ "Volume": [...], "Surface": [...] }`. The volume is a family of tests, and both
hemispheres together are another one: `Surface` regards them together, and so do the
corrected probabilities. For this reason, the meshes of both hemispheres are needed.

`NumberOfContrasts`, for conjunctions, is 1 if it is missing. Probabilities that cannot be
computed are ignored as thresholds, and missing in `stats()`: `getThresholdTypes(contrast)`
tells which ones are available.

| Field of `SpmThreshold` | | Default |
| --- | --- | --- |
| `heightThreshold`, `heightThresholdP` | of each voxel or vertex | all are shown |
| `heightThresholdType` | `unc` (uncorrected), `FWE` or `FDR` | `unc` |
| `extentThreshold`, `extentThresholdP` | of each cluster: its size, and its probability | all are shown |
| `extentThresholdType` | `unc`, `FWE` or `FDR` | `FDR` |

`createStatsTable(data, basinFilters, atlas)` puts the clusters and the peaks of the data of
an image together, both of the volume and of the surfaces, as rows with their structure and
their position. Peaks also have the size, the depth and the volume of their basin: those
that do not pass the filters are joined to the others. The data of an atlas, if given, name
the places whose structure is not in the file. Its `find(value)` tells the rows of what is at a point.

## @brainshow/spm/ui

React components, that require the same libraries as `@brainshow/view/ui`.

`SpmControls` changes an `SpmThreshold`. `SpmImageControls` does it for an image: what cannot
be computed for its contrast is disabled, and a button saves the thresholded map.

They can be the controls of the images of `@brainshow/view/ui`, instead of the threshold on the
values. `isStatistic(image)` and `defaultSpmThreshold`, of `@brainshow/spm`, tell which images
need them, and how they are shown at first:

```tsx
const catalog: Catalog = {
  ...others,
  getThreshold: (map) => (isStatistic(map) ? defaultSpmThreshold : undefined)
}

<Sidebar
  renderThreshold={(props) =>
    isStatistic(props.item.image) && <SpmImageControls {...props} />
  }
/>
```

`StatsPanel` is the table of clusters and peaks, which fills its container. It highlights the row of what is
at `position`, calls `onSelect` when a row is clicked, or the number of a cluster, and can be
downloaded as TSV, with names of the columns like those of the Matlab toolbox:

```tsx
<StatsPanel
  image={image}
  meshes={[left, right]} // for surfaces
  atlas={destrieux} // optional, for the names of the places
  position={position}
  onSelect={(position, kind) => setPosition(position)} // 'cluster' or 'basin'
/>
```

## Development

```bash
pnpm dev            # builds again after each change
pnpm check-types
pnpm test
```

### Comparison with SPM

`test/reference.test.ts` compares clusters and peaks with those of the original functions
of SPM, and basins with those of the Matlab toolbox: both are written by the test of the
toolbox (`test.ThresholdTest` in `matlab-ni-analysis`). It needs real data, so it is skipped by default:

```matlab
% In Matlab, with NI_TEST_RESULTS, NI_TEST_CONTRAST and NI_TEST_OUTPUT: see its help
runtests('test.ThresholdTest')
```

```bash
# Then, with the same folder as NI_TEST_OUTPUT
SPM_REFERENCE=/some/folder pnpm test
```

## License

[GPL-2.0-or-later](LICENSE), unlike the other packages: some functions are translated from those of
[SPM12](https://github.com/spm/spm12), Copyright (C) 1991, 1994-2020 Wellcome Centre for Human Neuroimaging, which has
this license. It also applies to the apps that contain this package.
