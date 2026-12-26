import { defineConfig } from "tsdown"

export default defineConfig([
  {
    entry: [
      "./src/index.ts",
      "./src/ui/index.ts",
    ],
    platform: "browser",
    dts: true,
    unbundle: true,
    fixedExtension: false,
    clean: false,
  },
])
