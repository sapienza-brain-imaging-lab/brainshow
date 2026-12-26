import { NVMesh } from "@niivue/niivue"
import { arrayEqual } from "./arrayEqual"
import {
  type BrainImage,
  type BrainLocation,
  type BrainMesh,
  BrainMeshData,
  getSurfaceMap,
  type Hemisphere,
  type ShownMap,
  type SurfaceData,
  type VertexLocation,
} from "@brainshow/data"
import { getLayers, type LayerMap } from "./layers"
import type { Niivue } from "./PanelController"
import type { MeshAppearance } from "./types"
import { createSurfaceLayer, type SurfaceLayer } from "./SurfaceLayer"

type ShownSurface = LayerMap<ShownMap<SurfaceData>>

export type MeshInstance = Omit<NVMesh, "layers"> & {
  layers: SurfaceLayer[]
  mesh: BrainMeshData
}

/**
 * Shows the mesh under the vertices where a layer has no data (NaN), and
 * darkens the layers with a lower brightness. Niivue would draw the sum of the
 * additive layers on top of all the others: here, it is where they are.
 */
export class LayeredMesh extends NVMesh {
  /** The sum of the additive layers, while the colors of the mesh are computed */
  private readonly sums = new WeakMap<
    Uint8Array,
    { below: Uint8Array; colors: Float32Array }
  >()

  override blendColormap(
    ...[u8, additive, layer, min, max, lut, invert]: Parameters<
      NVMesh["blendColormap"]
    >
  ) {
    // Niivue would paint NaNs in black, but it skips values below the minimum
    const missing = invert ? Infinity : -Infinity
    const values = Float32Array.from(layer.values as ArrayLike<number>, (v) =>
      Number.isNaN(v) ? missing : v,
    )
    const { brightness } = layer as SurfaceLayer
    const colors =
      brightness === 1
        ? lut
        : lut.map((value, i) => (i % 4 === 3 ? value : value * brightness))
    // That of Niivue remains empty, so that it draws nothing at the end
    const own = new Uint8Array(additive.length)
    super.blendColormap(
      u8,
      own,
      { ...layer, values },
      min,
      max,
      colors,
      invert,
    )
    if (layer.isAdditiveBlend) this.addLayer(u8, additive, own, layer.opacity)
  }

  /** As in slices: colors add up, and each layer hides a part of what is below */
  private addLayer(
    u8: Uint8Array,
    key: Uint8Array,
    colors: Uint8Array,
    opacity: number,
  ) {
    const numVertices = colors.length / 4
    // Each vertex has its position, its normal, and its color
    const stride = u8.length / numVertices
    let sum = this.sums.get(key)
    if (!sum) {
      sum = { below: u8.slice(), colors: new Float32Array(colors.length) }
      this.sums.set(key, sum)
    }
    for (let vertex = 0; vertex < numVertices; vertex++) {
      const from = vertex * 4
      if (colors[from + 3] === 0) continue
      const to = (vertex + 1) * stride - 4
      // The last component is how much of what is below is hidden
      sum.colors[from + 3]! += (1 - sum.colors[from + 3]!) * opacity
      const visible = 1 - sum.colors[from + 3]!
      for (let c = 0; c < 3; c++) {
        sum.colors[from + c]! += colors[from + c]! * opacity
        const color = sum.below[to + c]! * visible + sum.colors[from + c]!
        u8[to + c] = Math.min(Math.round(color), 255)
      }
    }
  }
}

/** The default shader of Niivue, except for the colors that are both bright and saturated */
const vividShader = `#version 300 es
precision highp int;
precision highp float;
uniform float opacity;
in vec4 vClr;
in vec3 vN;
out vec4 color;
void main() {
  vec3 l = normalize(vec3(0.0, 10.0, -5.0));
  vec3 n = normalize(vN);
  float diffuse = max(dot(n, l), 0.0);
  float specular = 0.2 * pow(max(dot(reflect(l, n), vec3(0.0, 0.0, 1.0)), 0.0), 10.0);
  vec3 shaded = vClr.rgb * (0.35 + 0.5 * diffuse) + specular;
  vec3 vivid = vClr.rgb * (0.58 + 0.34 * diffuse) + 0.75 * specular;
  float highest = max(max(vClr.r, vClr.g), vClr.b);
  float lowest = min(min(vClr.r, vClr.g), vClr.b);
  float amount = smoothstep(0.8, 1.0, highest) * (highest - lowest);
  color = vec4(mix(shaded, vivid, amount), opacity);
}`

const isSame = (a: ShownSurface[], b: ShownSurface[]) =>
  arrayEqual(
    a.flatMap(({ map, layer }) => [map, layer]),
    b.flatMap(({ map, layer }) => [map, layer]),
  )

export class MeshController {
  private vividShaderId = 0
  private appearance: MeshAppearance = {}
  private meshInstances: Record<Hemisphere, MeshInstance | undefined> = {
    L: undefined,
    R: undefined,
  }
  private meshOverlays: Record<Hemisphere, ShownSurface[]> = { L: [], R: [] }
  private mustRefresh: Record<Hemisphere, boolean> = { L: false, R: false }

  constructor(private readonly niivue: Niivue) {}

  initialize() {
    this.vividShaderId = this.niivue.setCustomMeshShader(vividShader, "vivid")
  }

  setAppearance({ meshColor, vividMeshes = false }: MeshAppearance) {
    const { appearance } = this
    if (
      String(meshColor) === String(appearance.meshColor) &&
      vividMeshes === appearance.vividMeshes
    )
      return
    this.appearance = { meshColor, vividMeshes }
    for (const hemisphere of ["L", "R"] as const) {
      const instance = this.meshInstances[hemisphere]
      if (!instance) continue
      this.applyAppearance(instance)
      this.mustRefresh[hemisphere] = true
    }
  }

  private applyAppearance(instance: MeshInstance) {
    const { meshColor = [255, 255, 255], vividMeshes } = this.appearance
    instance.rgba255 =
      instance.mesh.colors ?? Uint8Array.from([...meshColor, 255])
    instance.meshShaderIndex = vividMeshes ? this.vividShaderId : 0
  }

  /** Of the surfaces that are shown */
  get data() {
    const { L, R } = this.meshInstances
    return [L?.mesh, R?.mesh].filter((mesh) => mesh !== undefined)
  }

  /** The vertex that is drawn in a position of the scene */
  findVertex(target: BrainLocation) {
    return BrainMeshData.nearestVertex(this.data, target, {
      minDistance: 0,
      // Squared: triangles can be large, as in flat surfaces
      maxDistance: 25,
    })
  }

  /** Where a vertex is drawn in the scene, if it is */
  locate({ hemisphere, vertex }: VertexLocation): BrainLocation | undefined {
    const mesh = this.meshInstances[hemisphere]?.mesh
    if (!mesh || vertex >= mesh.numVertices) return
    const [x, y, z] = mesh.positions.subarray(vertex * 3, vertex * 3 + 3)
    return [x!, y!, z!]
  }

  set(
    hemisphere: Hemisphere,
    meshes: BrainMesh[],
    images: BrainImage[],
    fiducials: BrainMeshData[],
  ) {
    const meshData = meshes
      .map((mesh) => mesh.getData())
      .find((mesh) => mesh !== undefined && mesh?.hemisphere === hemisphere)
    const layers = getLayers(images, (data) => {
      const map = meshData && getSurfaceMap(data, meshData, fiducials)
      return map ? [map] : []
    })
    let shownMesh = this.meshInstances[hemisphere]
    let mustRefresh = false
    if (meshData) {
      if (meshData !== shownMesh?.mesh) {
        this.removeMesh(shownMesh)
        shownMesh = this.installMesh(meshData)!
        mustRefresh = this.mustRefresh[hemisphere] = true
      }
    } else if (shownMesh) {
      this.removeMesh(shownMesh)
      shownMesh = undefined
      mustRefresh = true
    }

    if (this.setMeshOverlays(shownMesh, hemisphere, layers))
      mustRefresh = this.mustRefresh[hemisphere] = true
    this.meshInstances[hemisphere] = shownMesh
    return mustRefresh
  }

  commit() {
    const mustRefresh = this.mustRefresh.L || this.mustRefresh.R
    if (this.mustRefresh.L) this.meshInstances.L?.updateMesh(this.niivue.gl)
    if (this.mustRefresh.R) this.meshInstances.R?.updateMesh(this.niivue.gl)
    this.mustRefresh.L = this.mustRefresh.R = false
    return mustRefresh
  }

  private setMeshOverlays(
    mesh: MeshInstance | undefined,
    hemisphere: Hemisphere,
    overlays: ShownSurface[],
  ) {
    if (mesh) {
      if (
        this.mustRefresh[hemisphere] ||
        !isSame(overlays, this.meshOverlays[hemisphere])
      ) {
        this.meshOverlays[hemisphere] = overlays
        mesh.layers = overlays.map(({ map, layer }) =>
          createSurfaceLayer(map, layer, mesh.mesh.indices),
        )
        return true
      }
    } else if (this.meshOverlays[hemisphere].length > 0) {
      this.meshOverlays[hemisphere] = []
    }
    return false
  }

  private installMesh(mesh: BrainMeshData) {
    if (!this.niivue.canvas) return
    const instance = new LayeredMesh(
      mesh.positions,
      mesh.indices,
      mesh.name,
      new Uint8Array([255, 255, 255, 255]), // see applyAppearance()
      1, // opacity,
      true, // visible,
      this.niivue.gl,
      null,
      null,
      null,
      null,
      null,
      true,
      mesh.hemisphere === "L" ? "CortexLeft" : "CortexRight",
    ) as unknown as MeshInstance
    instance.mesh = mesh
    this.applyAppearance(instance)
    this.niivue.meshes.push(instance)
    return instance
  }

  private removeMesh(mesh?: MeshInstance) {
    if (mesh) {
      const index = this.niivue.meshes.indexOf(mesh)
      if (index >= 0) {
        const instance = this.niivue.meshes[index]!
        instance.layers = []
        instance.unloadMesh(this.niivue.gl)
        this.niivue.meshes.splice(index, 1)
      }
    }
  }
}
