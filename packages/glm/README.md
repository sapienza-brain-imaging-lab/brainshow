# @brainshow/glm

Statistical models of [BIDS](https://bids.neuroimaging.io) datasets, for the server and the apps of
[@brainshow/bids](../bids): their files, the images that belong to them, and their design matrices.

| Export | Content |
| --- | --- |
| `@brainshow/glm/server` | `glmExtension`, which recognizes the models |
| `@brainshow/glm/client` | types, and functions that read the events and the groups of a design |
| `@brainshow/glm/ui` | Mantine components: `GlmResultTable`, `GlmResultDetails` |

```ts
import { runCli } from '@brainshow/bids/server'
import { glmExtension } from '@brainshow/glm/server'

runCli({ extensions: [glmExtension] })
```

## Models

Files with the same name, apart from these endings, in a `func` folder of a derivative, are a
model:

| File | Name | Content |
| --- | --- | --- |
| `_design.tsv` | `design` | design matrix |
| `_design.json` | `info` | subjects only: repetition time, runs, degrees of freedom |
| `_desc-adjusted_design.tsv` | `adjusted` | subjects only: the effects of interest, adjusted for the others |
| `_desc-filtered_design.tsv` | `filtered` | subjects only, optional: the whole matrix after high-pass filter and whitening, as used by the model |
| `_events.tsv` | `events` | subjects only: the events of all the runs, one after the other |
| `_desc-subjects_design.tsv` | `rows` | groups only: subject, group and condition of each row of the matrix |
| `_desc-adjusted_bold.dtseries.nii` or, for groups, `_desc-subjects_boldmap.dscalar.nii` | `data` | adjusted data, optional: also a scan |

`GlmResultDetails` draws the matrix from its values. As in SPM, zero is gray and each column is
divided by its largest absolute value. The orthogonality is that of the filtered matrix, if there
is one. Columns are grouped only by what their names have in common.

The images of the same folder, with the same entities (e.g. the same space), belong to the model.

They are the records of `bids/results` whose `resultType` is `glm`. `files` has the IDs of their
files, by name; a single record also has their `contents`, apart from the data: see `GlmContents`.

## License

[MIT](LICENSE)
