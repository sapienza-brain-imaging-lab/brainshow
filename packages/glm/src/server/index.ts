import type { CreateExtension } from '@brainshow/bids/server'
import { findModels } from './find'
import { readModel } from './read'

/** Recognizes the statistical models of a dataset, and the images that belong to them */
export const glmExtension: CreateExtension = () => ({
  name: 'glm',
  results: { find: findModels, read: readModel }
})
