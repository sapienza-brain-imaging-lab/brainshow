#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { runCli } from '@brainshow/bids/server'
import { glmExtension } from '@brainshow/glm/server'

runCli({
  name: 'bids-explorer',
  ui: fileURLToPath(new URL('../dist', import.meta.url)),
  extensions: [glmExtension]
})
