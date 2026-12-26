import type { BrainshowClientImpl } from "#/client/client"
import {
  type BrainFileData,
  type Hemisphere,
  type LoadBrainFileOptions,
  type Metadata,
  Query,
  type QueryContext,
} from "#/core"
import { inflateMesh } from "./inflate"
import type { BrainMeshData } from "./mesh"

export interface MeshOptions {
  /** E.g. "midthickness", "inflated" or "flat" */
  type?: string
  hemisphere?: Hemisphere
  /** Shows the surface without its folds */
  inflated?: boolean
}

export class BrainMesh extends Query<BrainMeshData> {
  static open(
    client: BrainshowClientImpl,
    {
      type,
      hemisphere,
      inflated,
      ...options
    }: LoadBrainFileOptions & MeshOptions,
  ) {
    const file = client.getFile(options)
    const mesh = new BrainMesh(
      client,
      file,
      type,
      hemisphere,
      ["meshfile", file.url],
      createLoad(client, file, hemisphere),
    )
    return inflated ? mesh.inflate() : mesh
  }

  private constructor(
    client: BrainshowClientImpl,
    readonly file: BrainFileData,
    /** What was given when it was opened, e.g. "midthickness" */
    readonly type: string | undefined,
    private readonly _hemisphere: Hemisphere | undefined,
    key: string[],
    load: (context: QueryContext) => Promise<BrainMeshData>,
    folded?: BrainMesh,
  ) {
    const { url, additionalUrl } = file
    super(client, key, load, folded, additionalUrl ? [url, additionalUrl] : [url])
  }

  /** The same surface without its folds: it is computed, not downloaded */
  inflate(): BrainMesh {
    return new BrainMesh(
      this.client,
      this.file,
      "inflated",
      this._hemisphere,
      ["inflated"],
      async () => inflateMesh(this.getData()!),
      this,
    )
  }

  get hemisphere() {
    // Files can define it: they may have been loaded by another mesh
    return this.getData()?.hemisphere ?? this._hemisphere
  }
}

function createLoad(
  client: BrainshowClientImpl,
  file: BrainFileData,
  hemisphere: Hemisphere | undefined,
) {
  const loader = client.getMeshLoader(file)
  return async ({ signal }: QueryContext) => {
    const loaders = client.createLoaders(signal)
    const [mesh, fiducial, metadata] = await Promise.all([
      loader({ hemisphere }, loaders),
      loadFiducial(client, file, hemisphere),
      file.metadataUrl
        ? loaders.loadJson<Metadata>(file.metadataUrl)
        : ({} as Metadata),
    ])
    mesh.fiducial = fiducial
    mesh.space = file.space
    mesh.topology = file.topology
    for (const key in metadata) file.metadata[key] = metadata[key]
    return mesh
  }
}

function loadFiducial(
  client: BrainshowClientImpl,
  file: BrainFileData,
  hemisphere: Hemisphere | undefined,
) {
  if (file.additionalUrl) {
    const fiducialFile = BrainMesh.open(client, {
      name: `${file.name}_fiducial.${file.extension}`,
      url: file.additionalUrl,
      properties: file.properties,
      space: file.space,
      topology: file.topology,
      hemisphere,
    })
    return fiducialFile.load()
  }
  return
}
