import { defineConfig } from 'tsdown'

// Apps in development mode are using these files: they must never disappear,
// but only be replaced by new ones with the same names
const stableFiles = { clean: false, hash: false }

export default defineConfig([
  {
    entry: ['./src/server/index.ts', './src/server/bin.ts'],
    outDir: './dist/server',
    platform: 'node',
    dts: true,
    fixedExtension: false,
    ...stableFiles
  },
  {
    // Built together, because both must use the same React context
    entry: { client: './src/client/index.ts', ui: './src/ui/index.ts' },
    outDir: './dist/browser',
    platform: 'browser',
    dts: true,
    fixedExtension: false,
    ...stableFiles
  }
])
