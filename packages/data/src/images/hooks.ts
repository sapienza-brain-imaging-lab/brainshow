import type { BrainFileData } from '#/core'
import type { ImageFileInfo } from './file'
import { hasLabels } from './lut'
import {
  changeRenderOptions,
  completeRenderOptions,
  getDefaultRenderOptions,
  type PartialRenderOptions,
  type RenderOptions
} from './render'
import { defaultThresholder, type Thresholder } from './thresholds'

/** An image whose file has been read, but that has not been prepared yet */
export interface LoadedImage {
  /** Its `metadata` can be changed, for instance to add the contrast of SPM */
  readonly file: BrainFileData
  /** How it would be shown, after the plugin and the previous hooks */
  readonly render: RenderOptions
  /** Only what was given to `openImage()`, if anything */
  readonly requested?: PartialRenderOptions
  readonly numFrames: number
  readonly hasVolume: boolean
  readonly hasSurface: boolean
  /**
   * How the thresholds of its maps are computed. By default, they are only
   * compared with the values: hooks can replace it.
   */
  thresholder: Thresholder
}

/** How an image is shown at first, after calling the hooks */
interface HookResult {
  readonly render: RenderOptions
  readonly thresholder: Thresholder
}

/**
 * Called when a file and its metadata have been read, before evaluating
 * thresholds and colors. The options that it returns, if any, prevail over the
 * current ones. Maps can be moved to another layer, where the options that are
 * not given are the default ones; atlases must remain atlases.
 */
export type ImageLoadHook = (
  image: LoadedImage
  // biome-ignore lint/suspicious/noConfusingVoidType: hooks may return nothing
) => PartialRenderOptions | void | Promise<PartialRenderOptions | void>

/** Hooks can change the metadata: they must run once each time a file is read */
const results = new WeakMap<ImageFileInfo, Promise<HookResult>>()

export function runLoadHooks(
  info: ImageFileInfo,
  hooks: readonly ImageLoadHook[],
  requested: PartialRenderOptions | undefined
) {
  let result = results.get(info)
  if (!result) {
    result = run(info, hooks, requested)
    results.set(info, result)
    // To be tried again
    result.catch(() => results.delete(info))
  }
  return result
}

async function run(
  info: ImageFileInfo,
  hooks: readonly ImageLoadHook[],
  requested: PartialRenderOptions | undefined
): Promise<HookResult> {
  const isAtlas = hasLabels(info)
  let render = completeRenderOptions(
    info.render ??
      requested ??
      getDefaultRenderOptions(isAtlas ? 'region' : 'background', isAtlas),
    isAtlas
  )
  let thresholder = defaultThresholder
  for (const hook of hooks) {
    const image: LoadedImage = {
      file: info.file,
      render,
      requested,
      numFrames: info.numFrames,
      hasVolume: !!info.volume,
      hasSurface: !!info.surface.L || !!info.surface.R,
      thresholder
    }
    const changes = await hook(image)
    thresholder = image.thresholder
    if (changes) render = changeRenderOptions(render, changes)
  }
  return { render, thresholder }
}
