#!/usr/bin/env node
import { execSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const root = new URL("..", import.meta.url).pathname;
const dirs = ["apps", "packages"];

let hasIssues = false;

for (const dir of dirs) {
  const basePath = join(root, dir);
  if (!existsSync(basePath)) continue;
  for (const pkg of readdirSync(basePath)) {
    const pkgDir = join(basePath, pkg);
    const pkgJson = join(pkgDir, "package.json");
    if (!existsSync(pkgJson)) continue;
    const { name } = require(pkgJson);
    console.log(`\n\x1b[1m\x1b[36m=== ${name} ===\x1b[0m`);
    try {
      execSync("depcheck", { cwd: pkgDir, stdio: "inherit" });
    } catch {
      hasIssues = true;
    }
  }
}

process.exit(hasIssues ? 1 : 0);
