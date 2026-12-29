# brainshow

Libraries and web apps to look at brain images in the browser, and to share
[BIDS](https://bids.neuroimaging.io) datasets with colleagues and participants.

| Folder | |
| --- | --- |
| [@brainshow/view](packages/view) | React components that show volumes, surfaces and maps, based on [NiiVue](https://niivue.com) |
| [@brainshow/data](packages/data) | loads images and surfaces, and keeps their data, labels, thresholds and options |
| [@brainshow/spm](packages/spm) | thresholds and statistics of SPM, with their controls |
| [@brainshow/bids](packages/bids) | server that publishes BIDS datasets, with its React client and UI components |
| [@brainshow/glm](packages/glm) | recognizes the statistical models of the datasets, and shows their design matrices |
| [apps/server](apps/server) | server of the apps, with all its extensions |
| [apps/bids-explorer](apps/bids-explorer) | app to explore BIDS datasets |
| [apps/brainshow](apps/brainshow) | app that shows their maps and atlases on surfaces and slices |

## Getting started

Node.js 22 or later and [pnpm](https://pnpm.io) are required.

```bash
pnpm install
pnpm build
pnpm start /path/to/dataset
```

Then open <http://localhost:3030>: it leads to `bids-explorer`, while BrainShow is in
[/brainshow](http://localhost:3030/brainshow/). This server only accepts connections from the same
computer, and shows everything to all its users. Before publishing datasets on the web,
choose who can see them: read
[Public server](packages/bids/README.md#public-server).

## Development

```bash
pnpm dev
pnpm build
pnpm lint
pnpm turbo run check-types
pnpm -r test
```

`pnpm dev` builds the packages again when they change, and starts `bids-explorer` on
<http://localhost:4175> and BrainShow on <http://localhost:4176>. Both use
[their server](apps/server), on port 3030, which starts again when it is built.

Its database is `.data/bids.sqlite`, ignored by git. At first it is empty: add your
datasets in `bids-explorer`, with "Manage datasets". They are remembered, until you remove
them or their folders disappear. This server is
[local](packages/bids/README.md#local-server): it shows all the data.

## Release

The packages are published on [npm](https://www.npmjs.com/org/brainshow). Change the version in the
`package.json` of those that changed, commit, and run

```bash
pnpm release
```

It skips the packages whose version is already there. The apps are not published.

The image with the server and both apps is published on GitHub when a release is created there. Change the version in the
main `package.json`, commit, push, and run

```bash
pnpm release:github
```

It needs the [GitHub CLI](https://cli.github.com).

## Deployment

The [Dockerfile](Dockerfile) makes an image with the server and both apps: see
[Docker](packages/bids/README.md#docker). To look at datasets that are on a computer shared with others, see
[On a shared computer](packages/bids/README.md#on-a-shared-computer).

**Never add datasets, access codes or secrets to this repository.**

## License

[MIT](LICENSE), apart from [@brainshow/spm](packages/spm), which contains functions translated from SPM, and
the two web apps, which contain it: they are [GPL-2.0-or-later](packages/spm/LICENSE).
