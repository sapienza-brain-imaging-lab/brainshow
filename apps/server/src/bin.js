#!/usr/bin/env node
import { runCli } from '@brainshow/bids/server'
import { glmExtension } from '@brainshow/glm/server'

runCli({ name: 'brainshow-server', extensions: [glmExtension] })
