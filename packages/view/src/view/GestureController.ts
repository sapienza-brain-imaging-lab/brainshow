import type { Niivue, PanelController } from './PanelController'
import type { Point } from './rotate'
import type { SelectionOptions } from './types'

/** A slice, or a rendering, on the canvas */
export type Tile = Niivue['screenSlices'][number]

/** What the user can do both with slices and with surfaces */
export interface TileController {
  /** Follows a drag, around the line of sight */
  roll(tile: Tile, from: Point, to: Point): void
  /** By some pixels of the canvas */
  pan(tile: Tile, dx: number, dy: number): void
  zoomBy(factor: number, around: Point): void
}

type Keys = Pick<MouseEvent, 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>

const noKeys: Keys = {
  altKey: false,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false
}

type Drag = {
  move: (from: Point, to: Point) => void
  cursor: string
  last: Point
  hasMoved: boolean
  /** What to do if it does not move */
  click?: () => void
}

/** A drawing, white with a black border; the point is that of the click */
const createCursor = (path: string, [x, y]: Point, fallback: string) => {
  const line = (color: string, width: number) =>
    `<path d="${path}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
  const image = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24">${line('black', 4)}${line('white', 2)}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(image)}") ${x} ${y}, ${fallback}`
}

/** An arrow around the pointer */
const rotation = createCursor(
  'M4.05 11a8 8 0 1 1 .5 4m-.5 5v-5h5',
  [12, 12],
  'move'
)

/** A crosshair, open around the point, with the star of the magic wand */
const selection = createCursor(
  'M10 2v5M10 13v5M2 10h5M13 10h5M10 10h.01M19 14l1 3l2 1l-2 1l-1 2l-1-2l-2-1l2-1z',
  [10, 10],
  'cell'
)

/** In pixels of the page: shorter drags are clicks */
const tremor = 3
/** In pixels of the page: how much two fingers move for each step */
const pinchStep = 4

/** In milliseconds, before telling that the mouse is still */
const restDelay = 400

const getDistance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

export function getWheelFactor({
  deltaX,
  deltaY,
  deltaMode,
  ctrlKey
}: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey'>) {
  // With Shift, some browsers scroll horizontally
  const delta = (deltaY || deltaX) * (deltaMode === 0 ? 1 : 30)
  // Pinching a trackpad produces smaller changes, reported as Ctrl + wheel
  const change = delta * (ctrlKey ? 0.01 : 0.002)
  return Math.exp(-Math.min(0.25, Math.max(-0.25, change)))
}

/** Only in Safari, when pinching a trackpad */
type SafariGestureEvent = MouseEvent & { scale: number }

/**
 * All that the user does on the canvas: NiiVue does not listen to it.
 *
 * - A click moves the crosshair.
 * - Drags turn slices and flat surfaces around the line of sight, and the other
 *   surfaces in 3D, or around the line of sight with Shift. With Alt, they move
 *   what is shown. The cursor tells what a drag does.
 * - A click with Ctrl or, on a Mac, Cmd, selects what is there; also with Alt, only a
 *   part of it; also with Shift, it adds it to the selection, or removes it.
 * - The wheel moves through the slices, and zooms surfaces. With Alt, Shift, Ctrl
 *   or Cmd, or by pinching a trackpad, slices are also zoomed.
 * - When the mouse stops, the panel tells where: see `rest`.
 * - A finger moves the crosshair of the slices, and turns surfaces; two fingers
 *   do the same as the wheel.
 */
export class GestureController {
  private events?: AbortController
  /** Mouse buttons or fingers that are pressed */
  private readonly pressed = new Map<number, Point>()
  private drag?: Drag
  /** Of two fingers, at the last step */
  private pinch?: number
  private safariScale = 1
  /** Where the mouse is, or seems to be, still */
  private rest?: { point: Point; timer: ReturnType<typeof setTimeout> }
  /** The one of the canvas, when no key is pressed */
  private cursor = ''
  /** There, Ctrl + click is a right click */
  private readonly isMac = /Mac/.test(navigator.platform)

  constructor(
    private readonly niivue: Niivue,
    private readonly panel: PanelController
  ) {}

  initialize() {
    const { canvas } = this.niivue
    if (!canvas || this.events) return
    this.cursor = canvas.style.cursor
    // Otherwise, the browser would scroll the page, or select its text
    canvas.style.touchAction = 'none'
    canvas.style.userSelect = 'none'
    canvas.style.webkitUserSelect = 'none'
    this.events = new AbortController()
    const { signal } = this.events
    const active = { signal, passive: false }
    canvas.addEventListener('pointerdown', this.onDown, { signal })
    canvas.addEventListener('pointermove', this.onMove, { signal })
    canvas.addEventListener('pointerup', this.onUp, { signal })
    canvas.addEventListener('pointercancel', this.onCancel, { signal })
    canvas.addEventListener('pointerleave', this.endRest, { signal })
    canvas.addEventListener('contextmenu', this.onContextMenu, { signal })
    canvas.addEventListener('wheel', this.onWheel, active)
    // Touch screens also have these events, for two fingers
    if (navigator.maxTouchPoints === 0) {
      canvas.addEventListener('gesturestart', this.onSafariGesture, active)
      canvas.addEventListener('gesturechange', this.onSafariGesture, active)
    }
    // Keys can also be pressed while the pointer is still, or in another window
    window.addEventListener('keydown', this.showKeys, { signal })
    window.addEventListener('keyup', this.showKeys, { signal })
    window.addEventListener('blur', () => this.showKeys(noKeys), { signal })
  }

  cleanup() {
    this.events?.abort()
    this.events = undefined
    this.cancel()
    this.endRest()
  }

  private readonly endRest = () => {
    if (!this.rest) return
    clearTimeout(this.rest.timer)
    this.rest = undefined
    this.panel.rest.callback?.()
  }

  private startRest(
    { pointerType, clientX, clientY }: PointerEvent,
    point: Point
  ) {
    if (pointerType === 'touch' || !this.panel.rest.callback) return
    if (this.rest && !this.hasMoved(this.rest.point, point)) return
    this.endRest()
    const timer = setTimeout(() => {
      const xyz = this.panel.picker.locate(point)
      if (xyz) this.panel.rest.callback?.({ xyz, clientX, clientY })
    }, restDelay)
    this.rest = { point, timer }
  }

  /** The hand can tremble */
  private hasMoved(from: Point, to: Point) {
    return getDistance(from, to) >= tremor * this.niivue.uiData.dpr!
  }

  private readonly onDown = (event: PointerEvent) => {
    this.endRest()
    if (event.button !== 0) return
    const point = this.panel.picker.getPoint(event)
    this.panel.camera.stop()
    this.niivue.canvas!.setPointerCapture(event.pointerId)
    this.pressed.set(event.pointerId, point)
    this.drag = this.pressed.size === 1 ? this.getDrag(event, point) : undefined
    this.pinch = this.getPinch()
    if (this.drag && event.altKey) this.setCursor(this.drag.cursor)
  }

  private readonly onMove = (event: PointerEvent) => {
    const point = this.panel.picker.getPoint(event)
    if (!this.pressed.has(event.pointerId)) {
      this.showKeys(event)
      this.startRest(event, point)
      const { callback } = this.panel.hover
      const location = callback && this.panel.picker.locate(point)
      if (location) callback(this.panel.fromScene(location))
      return
    }
    this.pressed.set(event.pointerId, point)
    if (this.pinch !== undefined) this.onPinch(this.pinch)
    const { drag } = this
    if (!drag) return
    // Otherwise, it is a click
    if (!drag.hasMoved && !this.hasMoved(drag.last, point)) return
    drag.hasMoved = true
    this.setCursor(drag.cursor)
    const { last } = drag
    drag.last = point
    drag.move(last, point)
  }

  private readonly onUp = (event: PointerEvent) => {
    const { drag } = this
    this.onCancel(event)
    if (drag && !drag.hasMoved) drag.click?.()
    this.showKeys(event)
  }

  private readonly onCancel = ({ pointerId }: PointerEvent) => {
    this.pressed.delete(pointerId)
    this.drag = undefined
    this.pinch = this.getPinch()
  }

  private cancel() {
    this.pressed.clear()
    this.drag = undefined
    this.pinch = undefined
  }

  /** On a Mac, also Ctrl + click: a menu can hide the end of the drag */
  private readonly onContextMenu = (event: MouseEvent) => {
    // A long touch, instead, can still become a drag
    if ((event as PointerEvent).pointerType !== 'touch') this.cancel()
  }

  private getDrag(event: PointerEvent, point: Point): Drag | undefined {
    const tile = this.getTile(point)
    if (!tile) return
    const { camera, slices, location, picker } = this.panel
    const isSlice = this.isSlice(tile)
    const controller = isSlice ? slices : camera
    const start = { last: point, hasMoved: false }
    if (this.isSelecting(event))
      return {
        ...start,
        cursor: selection,
        move: () => {},
        click: () =>
          this.select(point, { extend: event.shiftKey, part: event.altKey })
      }
    if (event.altKey)
      return {
        ...start,
        cursor: 'grabbing',
        move: (from, to) =>
          controller.pan(tile, to[0] - from[0], to[1] - from[1])
      }
    if (event.shiftKey)
      return {
        ...start,
        cursor: rotation,
        move: (from, to) => controller.roll(tile, from, to)
      }
    const choose = (point: Point) => {
      const xyz = picker.locate(point)
      // Outside the surface, nothing is chosen
      if (xyz || !isSlice) location.choose(xyz)
    }
    const click = () => choose(point)
    if (isSlice && event.pointerType === 'touch')
      return {
        ...start,
        cursor: this.cursor,
        move: (_, to) => choose(to),
        click
      }
    return {
      ...start,
      cursor: rotation,
      move:
        isSlice || this.niivue.isFlat
          ? (from, to) => controller.roll(tile, from, to)
          : (from, to) => camera.rotate(to[0] - from[0], to[1] - from[1]),
      click
    }
  }

  private isSelecting({ ctrlKey, metaKey }: Keys) {
    return !!this.panel.selection.callback && (this.isMac ? metaKey : ctrlKey)
  }

  private select(point: Point, options: SelectionOptions) {
    const xyz = this.panel.picker.locate(point)
    const position = xyz && this.panel.fromScene(xyz)
    if (position) this.panel.selection.callback?.(position, options)
  }

  private getPinch() {
    const [a, b, ...others] = this.pressed.values()
    return a && b && others.length === 0 ? getDistance(a, b) : undefined
  }

  private onPinch(before: number) {
    const after = this.getPinch()!
    if (Math.abs(after - before) < pinchStep * this.niivue.uiData.dpr!) return
    this.pinch = after
    const [point] = this.pressed.values()
    const tile = this.getTile(point!)
    if (!tile) return
    const { slices, camera } = this.panel
    if (this.isSlice(tile)) slices.scroll(after > before ? 1 : -1, point!)
    else camera.zoomBy(after / before)
  }

  private readonly onWheel = (event: WheelEvent) => {
    event.preventDefault()
    this.endRest()
    const point = this.panel.picker.getPoint(event)
    const tile = this.getTile(point)
    const { deltaX, deltaY, altKey, shiftKey, ctrlKey, metaKey } = event
    if (!tile || (deltaX === 0 && deltaY === 0)) return
    if (altKey || shiftKey || ctrlKey || metaKey || !this.isSlice(tile))
      this.zoom(tile, getWheelFactor(event), point)
    else if (deltaY !== 0) this.panel.slices.scroll(deltaY > 0 ? 1 : -1, point)
  }

  private readonly onSafariGesture = (event: Event) => {
    event.preventDefault()
    const { type, scale } = event as SafariGestureEvent
    const factor = scale / this.safariScale
    this.safariScale = type === 'gesturestart' ? 1 : scale
    if (type === 'gesturestart') return
    const point = this.panel.picker.getPoint(event as SafariGestureEvent)
    const tile = this.getTile(point)
    if (tile) this.zoom(tile, factor, point)
  }

  private zoom(tile: Tile, factor: number, point: Point) {
    const { slices, camera } = this.panel
    const controller = this.isSlice(tile) ? slices : camera
    controller.zoomBy(factor, point)
  }

  private getTile([x, y]: Point): Tile | undefined {
    return this.niivue.screenSlices[this.niivue.tileIndex(x, y)]
  }

  /** Otherwise, it shows surfaces or a rendering */
  private isSlice({ axCorSag }: Tile) {
    return axCorSag <= 2
  }

  private setCursor(cursor: string) {
    this.niivue.canvas!.style.cursor = cursor
  }

  private readonly showKeys = (keys: Keys) => {
    if (this.drag) return
    this.setCursor(
      this.isSelecting(keys)
        ? selection
        : keys.altKey
          ? 'grab'
          : keys.shiftKey
            ? rotation
            : this.cursor
    )
  }
}
