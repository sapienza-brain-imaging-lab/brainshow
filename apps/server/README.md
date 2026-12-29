# brainshow-server

The server of the apps: that of [@brainshow/bids](../../packages/bids/README.md#server), with the same
options, and its extensions, such as [@brainshow/glm](../../packages/glm).

```bash
pnpm turbo run build --filter brainshow-server^...
node apps/server/src/bin.js [options] [<dataset folder>...]
```
