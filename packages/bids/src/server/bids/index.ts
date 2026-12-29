/**
 * All that the server needs to know about BIDS: how a folder becomes a list of
 * records, and where their metadata are. The rest of the server only imports
 * this file, while this folder knows nothing about the database and requests.
 */
export {
  checkRawDataset,
  isIgnored,
  type Links,
  type Recognizers,
  readDataset,
  readDescription,
  readIgnore
} from './folder'
export { findApplicable, type IndexedFile } from './indexer'
export {
  readScanMetadata,
  readSessionMetadata,
  readSidecars,
  readSubjectMetadata,
  readTaskMetadata
} from './metadata'
export type { FoundResult, ResultType, ResultTypes } from './results'
