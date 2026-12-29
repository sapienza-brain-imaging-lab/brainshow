import type { IndexedFile } from './indexer'

export type FoundResult = {
  /** Its main file: the result has the same entities */
  file: IndexedFile
  /** All its files, by what they contain. Those that are missing are ignored */
  files: Record<string, IndexedFile | undefined>
  /** Those that belong to it: an image can only belong to one result */
  images: IndexedFile[]
}

/** How to recognize the results of a kind of analysis, and to read them */
export type ResultType = {
  /** Given all the files of a dataset */
  find(files: IndexedFile[]): FoundResult[]
  /** The contents of a result, given the full paths of its files */
  read(paths: Record<string, string>): Promise<object>
}

/** By name */
export type ResultTypes = ReadonlyMap<string, ResultType>
