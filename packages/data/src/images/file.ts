import type { BrainshowClientImpl } from "#/client/client"
import {
  type BrainFileData,
  getFileKey,
  type LoadBrainFileOptions,
  type Metadata,
  Query,
  type QueryContext,
} from "#/core"
import { joinHemispheres } from "./hemispheres"
import type { ImageFileContents, ImageOptions } from "./types"

export type ImageFileInfo = ImageFileContents & {
  file: BrainFileData
}

export class ImageFile extends Query<ImageFileInfo> {
  static open(
    client: BrainshowClientImpl,
    fileOptions: LoadBrainFileOptions,
    options: ImageOptions,
  ) {
    const file = client.getFile(fileOptions)
    const { rightUrl, properties } = file
    const files = rightUrl
      ? [
          { ...file, properties: { ...properties, hemisphere: "L" } },
          {
            ...file,
            url: rightUrl,
            properties: { ...properties, hemisphere: "R" },
          },
        ]
      : [file]
    const openers = files.map((file) => client.getImageLoader(file))
    const first = client.getFirstOptions(file)
    const load = async ({ signal }: QueryContext) => {
      const loaders = client.createLoaders(signal)
      const [[contents, right], metadata] = await Promise.all([
        Promise.all(
          openers.map((open) =>
            open({ ...options, render: first.requested }, loaders),
          ),
        ),
        file.metadataUrl
          ? loaders.loadJson<Metadata>(file.metadataUrl)
          : ({} as Metadata),
      ])
      for (const key in metadata) file.metadata[key] = metadata[key]
      return right ? joinHemispheres(contents!, right, file.name) : contents!
    }
    return new ImageFile(client, file, load, files.map(({ url }) => url))
  }

  /** Something that is only in memory: its address is just a name */
  static create(
    client: BrainshowClientImpl,
    fileOptions: LoadBrainFileOptions,
    contents: ImageFileContents,
  ) {
    const file = client.getFile(fileOptions)
    return new ImageFile(client, file, async () => contents, [])
  }

  private constructor(
    client: BrainshowClientImpl,
    readonly file: BrainFileData,
    load: (context: QueryContext) => Promise<ImageFileContents>,
    urls: readonly string[],
  ) {
    super(
      client,
      ["imagefile", getFileKey(file)],
      async (context: QueryContext) => ({ file, ...(await load(context)) }),
      undefined,
      urls,
    )
  }
}
