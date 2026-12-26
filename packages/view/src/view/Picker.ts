import { mat4, vec4 } from "gl-matrix"
import type { BrainLocation } from "@brainshow/data"
import type { Niivue } from "./PanelController"
import type { Point } from "./rotate"

/** Finds which point of the scene is at a point of the canvas */
export class Picker {
  private shaderId?: number

  constructor(private readonly niivue: Niivue) {}

  initialize() {
    if (this.shaderId !== undefined || !this.niivue.canvas) return

    // report depth for fragment
    // https://github.com/rii-mango/Papaya/blob/782a19341af77a510d674c777b6da46afb8c65f1/src/js/viewer/screensurface.js#L89
    const fragMeshDepthShader = `#version 300 es
precision highp int;
precision highp float;
uniform float opacity;
in vec4 vClr;
out vec4 color;
vec4 packFloatToVec4i(const float value) {
	const vec4 bitSh = vec4(256.0*256.0*256.0, 256.0*256.0, 256.0, 1.0);
	const vec4 bitMsk = vec4(0.0, 1.0/256.0, 1.0/256.0, 1.0/256.0);
	vec4 res = fract(value * bitSh);
	res -= res.xxyz * bitMsk;
	return res;
}
void main() {
	color = packFloatToVec4i(gl_FragCoord.z);
}`

    this.shaderId = this.niivue.setCustomMeshShader(fragMeshDepthShader, "pick")
  }

  /** Of the canvas, in its pixels */
  getPoint({ clientX, clientY }: MouseEvent): Point {
    const { left, top } = this.niivue.canvas!.getBoundingClientRect()
    const dpr = this.niivue.uiData.dpr!
    return [(clientX - left) * dpr, (clientY - top) * dpr]
  }

  locate([x, y]: Point): BrainLocation | undefined {
    const { volumes, meshes } = this.niivue
    if (volumes.length === 0 && meshes.length === 0) return
    const renderTile = this.niivue.inRenderTile(x, y)
    if (renderTile >= 0) {
      const mm = this.pickRenderDepth([x, y], renderTile)
      return mm && [mm[0], mm[1], mm[2]]
    }
    const frac = this.niivue.canvasPos2frac([x, y])
    if (frac[0] < 0) return
    const mm = this.niivue.frac2mm(frac)
    return [mm[0], mm[1], mm[2]]
  }

  private pickRenderDepth([x, y]: Point, renderTile: number): vec4 | undefined {
    const ltwh = this.niivue.screenSlices[renderTile]!.leftTopWidthHeight
    const mvpMatrix = this.niivue.calculateMvpMatrix(
      null,
      ltwh,
      this.niivue.scene.renderAzimuth,
      this.niivue.scene.renderElevation,
    )[0]!

    const fracX = (x - ltwh[0]!) / ltwh[2]!
    const fracY = (this.niivue.gl.canvas.height - y - ltwh[1]!) / ltwh[3]!

    // Set custom pick shader and draw scene
    const shaders = this.niivue.meshes.map((mesh) => mesh.meshShaderIndex)
    this.niivue.meshes.forEach((mesh) => {
      mesh.meshShaderIndex = this.shaderId!
    })
    // Its color would be read as a depth, where it is in front of the surface
    const { show3Dcrosshair } = this.niivue.opts
    this.niivue.opts.show3Dcrosshair = false
    this.niivue.drawScene()

    // Readout depth
    const rgbaPixel = new Uint8Array(4)
    this.niivue.gl.readPixels(
      x, // x
      this.niivue.gl.canvas.height - y - 1, // y
      1, // width
      1, // height
      this.niivue.gl.RGBA, // format
      this.niivue.gl.UNSIGNED_BYTE, // type
      rgbaPixel,
    )

    // Restore original shaders
    this.niivue.meshes.forEach((mesh, index) => {
      mesh.meshShaderIndex = shaders[index]!
    })
    this.niivue.opts.show3Dcrosshair = show3Dcrosshair
    this.niivue.drawScene()

    if (rgbaPixel[3] === this.niivue.VOLUME_ID) {
      return
    }
    const depthZ = unpackFloatFromVec4i(rgbaPixel)
    if (depthZ >= 1.0) {
      return
    }

    // todo: check when top is not zero: leftTopWidthHeight[1]
    const mm = unProject(fracX, fracY, depthZ, mvpMatrix)
    // n.b. true as renderings are ALWAYS in MM world space. not fractional
    const frac = this.niivue.mm2frac(mm, 0, true)
    if (
      frac[0] < 0 ||
      frac[0] > 1 ||
      frac[1] < 0 ||
      frac[1] > 1 ||
      frac[2] < 0 ||
      frac[2] > 1
    ) {
      return
    }
    return mm
  }
}

function unProject(
  winX: number,
  winY: number,
  winZ: number,
  mvpMatrix: mat4,
): vec4 {
  // https://github.com/bringhurst/webgl-unproject
  const inp = vec4.fromValues(winX, winY, winZ, 1.0)
  const finalMatrix = mat4.clone(mvpMatrix)
  // mat.mat4.multiply(finalMatrix, model, proj);
  mat4.invert(finalMatrix, finalMatrix)
  // view is leftTopWidthHeight
  /* Map to range -1 to 1 */
  inp[0] = inp[0] * 2 - 1
  inp[1] = inp[1] * 2 - 1
  inp[2] = inp[2] * 2 - 1
  const out = vec4.create()
  vec4.transformMat4(out, inp, finalMatrix)
  if (out[3] === 0.0) {
    return out
  } // error
  out[0] /= out[3]
  out[1] /= out[3]
  out[2] /= out[3]
  return out
}

function unpackFloatFromVec4i(val: Uint8Array): number {
  // Convert 32-bit rgba to float32
  // https://github.com/rii-mango/Papaya/blob/782a19341af77a510d674c777b6da46afb8c65f1/src/js/viewer/screensurface.js#L552
  const bitSh = [
    1.0 / (256.0 * 256.0 * 256.0),
    1.0 / (256.0 * 256.0),
    1.0 / 256.0,
    1.0,
  ]
  return (
    (val[0]! * bitSh[0]! +
      val[1]! * bitSh[1]! +
      val[2]! * bitSh[2]! +
      val[3]! * bitSh[3]!) /
    255.0
  )
}
