import { defineConfig } from "tsdown"

export default defineConfig([
  {
    entry: ["./src/index.ts", "./src/react/index.ts"],
    platform: "browser",
    dts: true,
    unbundle: true,
    fixedExtension: false,
    clean: false,
  },
])
