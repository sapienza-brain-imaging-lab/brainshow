# bids-explorer

Web app to explore one or more [BIDS](https://bids.neuroimaging.io) datasets,
made with the server and the components of `@brainshow/bids` and `@brainshow/glm`.

```bash
pnpm turbo run build --filter bids-explorer
node apps/bids-explorer/bin/bids-explorer.js /path/to/dataset [/path/to/another]
```

Then open <http://localhost:3030>. Datasets can also be added and removed there,
in "Manage datasets". All the options, the SSH tunnel and how to choose who can
see each dataset in a public server are described in the [README of @brainshow/bids](../../packages/bids/README.md).

If the server has plugins, some datasets can be meant for other apps: they are only listed in
"Manage datasets".

"Open BrainShow", in the bar at the top, opens the maps and atlases of the dataset in
[BrainShow](../brainshow/README.md), in a new tab. "Open in BrainShow", next to the preview of
an image or of a surface, shows it at first. For a GLM, it shows one of its
maps, and only has the others of the same GLM in the menus. These links are only there if the
server knows the address of BrainShow, with `--viewer`: the command above does not, while
`pnpm start`, in the root of the monorepo, starts both apps.

## Development

`pnpm dev`, in the root of the monorepo, starts the app on <http://localhost:4175>, with
[the server](../server/README.md): see [Development](../../README.md#development). To use another
server, start only the app from this folder:

```bash
BIDS_SERVER=http://localhost:3031 pnpm dev
```
