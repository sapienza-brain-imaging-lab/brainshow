import { beforeEach, expect, test, vi } from 'vitest'
import { GestureController } from '#/view/GestureController'
import type { Niivue, PanelController } from '#/view/PanelController'

/** On the left, a slice; on the right, a surface */
const tiles = [{ axCorSag: 0 }, { axCorSag: 4 }]

function setup() {
  const canvas = Object.assign(new EventTarget(), {
    style: { cursor: 'crosshair' } as CSSStyleDeclaration,
    setPointerCapture: () => {}
  })
  const niivue = {
    canvas,
    uiData: { dpr: 1 },
    screenSlices: tiles,
    tileIndex: (x: number) => (x < 100 ? 0 : 1),
    isFlat: false
  }
  const controller = () => ({ roll: vi.fn(), pan: vi.fn(), zoomBy: vi.fn() })
  const panel = {
    camera: { ...controller(), rotate: vi.fn(), stop: vi.fn() },
    slices: { ...controller(), scroll: vi.fn() },
    location: { choose: vi.fn() },
    hover: {},
    rest: {} as PanelController['rest'],
    selection: {} as PanelController['selection'],
    fromScene: (xyz: number[]) => xyz,
    picker: {
      getPoint: ({ clientX, clientY }: MouseEvent) => [clientX, clientY],
      locate: ([x, y]: number[]) => [x, y, 0]
    }
  }
  const gestures = new GestureController(
    niivue as unknown as Niivue,
    panel as unknown as PanelController
  )
  gestures.initialize()
  const fire = (type: string, clientX: number, clientY: number, more = {}) => {
    const event = new Event(type, { cancelable: true })
    const fields = { clientX, clientY, button: 0, pointerId: 1, deltaMode: 0, shiftKey: false, altKey: false }
    canvas.dispatchEvent(Object.assign(event, fields, more))
  }
  const drag = (from: number[], to: number[], more = {}) => {
    fire('pointerdown', from[0]!, from[1]!, more)
    fire('pointermove', to[0]!, to[1]!, more)
    fire('pointerup', to[0]!, to[1]!, more)
  }
  return { ...panel, niivue, canvas, fire, drag }
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('navigator', { maxTouchPoints: 0, platform: 'Linux' })
})

test('a click chooses a point, even if the hand trembles', () => {
  const { drag, location, slices } = setup()
  drag([10, 10], [11, 11])
  expect(location.choose).toHaveBeenCalledExactlyOnceWith([10, 10, 0])
  drag([110, 10], [110, 10])
  expect(location.choose).toHaveBeenLastCalledWith([110, 10, 0])
  // The keys are for something else, and the right button for menus
  drag([10, 10], [10, 10], { altKey: true })
  drag([10, 10], [10, 10], { shiftKey: true })
  drag([10, 10], [10, 10], { button: 2 })
  expect(location.choose).toHaveBeenCalledTimes(2)
  expect(slices.roll).not.toHaveBeenCalled()
})

test('drags turn or move what is under the pointer', () => {
  const { drag, camera, slices, location, niivue } = setup()
  drag([10, 10], [20, 30])
  expect(slices.roll).toHaveBeenCalledExactlyOnceWith(
    tiles[0],
    [10, 10],
    [20, 30]
  )
  drag([10, 10], [20, 30], { altKey: true })
  expect(slices.pan).toHaveBeenCalledExactlyOnceWith(tiles[0], 10, 20)
  drag([110, 10], [120, 30])
  expect(camera.rotate).toHaveBeenCalledExactlyOnceWith(10, 20)
  drag([110, 10], [120, 30], { shiftKey: true })
  niivue.isFlat = true
  drag([110, 10], [120, 30])
  expect(camera.roll).toHaveBeenCalledTimes(2)
  expect(camera.rotate).toHaveBeenCalledOnce()
  expect(location.choose).not.toHaveBeenCalled()
})

test('the wheel moves through the slices, and zooms surfaces', () => {
  const { fire, camera, slices } = setup()
  fire('wheel', 10, 10, { deltaX: 0, deltaY: 5 })
  expect(slices.scroll).toHaveBeenCalledExactlyOnceWith(1, [10, 10])
  fire('wheel', 10, 10, { deltaX: 0, deltaY: 5, altKey: true })
  expect(slices.zoomBy).toHaveBeenCalledOnce()
  fire('wheel', 110, 10, { deltaX: 0, deltaY: -5 })
  expect(camera.zoomBy.mock.calls[0]![0]).toBeGreaterThan(1)
})

test('fingers move the crosshair, and two of them are not a click', () => {
  const { fire, drag, camera, slices, location } = setup()
  const touch = { pointerType: 'touch' }
  drag([10, 10], [20, 30], touch)
  expect(location.choose).toHaveBeenCalledExactlyOnceWith([20, 30, 0])
  const pinch = (x: number) => {
    fire('pointerdown', x, 10, touch)
    fire('pointerdown', x + 20, 10, { ...touch, pointerId: 2 })
    fire('pointermove', x + 40, 10, { ...touch, pointerId: 2 })
    fire('pointerup', x + 40, 10, { ...touch, pointerId: 2 })
    fire('pointerup', x, 10, touch)
  }
  pinch(10)
  expect(slices.scroll).toHaveBeenCalledExactlyOnceWith(1, [10, 10])
  pinch(110)
  expect(camera.zoomBy).toHaveBeenCalledExactlyOnceWith(2)
  expect(location.choose).toHaveBeenCalledOnce()
})

test('a menu interrupts a drag, and the cursor tells what the keys do', () => {
  const { fire, camera, canvas, location } = setup()
  fire('pointerdown', 110, 10)
  fire('contextmenu', 110, 10)
  fire('pointermove', 150, 10)
  fire('pointerup', 150, 10)
  expect(camera.rotate).not.toHaveBeenCalled()
  expect(location.choose).not.toHaveBeenCalled()
  fire('pointermove', 150, 10, { altKey: true })
  expect(canvas.style.cursor).toBe('grab')
  fire('pointermove', 150, 10)
  expect(canvas.style.cursor).toBe('crosshair')
})

test('Ctrl selects, or Cmd on a Mac', () => {
  const click = [10, 10]
  for (const platform of ['Linux', 'MacIntel']) {
    vi.stubGlobal('navigator', { maxTouchPoints: 0, platform })
    const { drag, fire, selection, location, slices, canvas } = setup()
    const [right, wrong] =
      platform === 'Linux' ? ['ctrlKey', 'metaKey'] : ['metaKey', 'ctrlKey']
    // Nobody is interested
    drag(click, click, { [right!]: true })
    expect(location.choose).toHaveBeenCalledOnce()
    const onSelect = vi.fn()
    selection.callback = onSelect
    drag(click, click, { [right!]: true })
    drag(click, click, { [right!]: true, shiftKey: true })
    drag(click, click, { [right!]: true, altKey: true })
    expect(onSelect.mock.calls).toEqual([
      [[10, 10, 0], { extend: false, part: false }],
      [[10, 10, 0], { extend: true, part: false }],
      [[10, 10, 0], { extend: false, part: true }]
    ])
    drag(click, [50, 50], { [right!]: true })
    drag(click, click, { [wrong!]: true })
    expect(onSelect).toHaveBeenCalledTimes(3)
    expect(slices.roll).not.toHaveBeenCalled()
    fire('pointermove', 10, 10, { [right!]: true })
    expect(canvas.style.cursor).toContain('cell')
  }
})

test('the panel tells where the mouse stops, until it moves again', () => {
  vi.useFakeTimers()
  const { fire, rest } = setup()
  const callback = vi.fn()
  rest.callback = callback
  fire('pointermove', 10, 10)
  vi.advanceTimersByTime(300)
  fire('pointermove', 30, 10)
  vi.advanceTimersByTime(300)
  expect(callback).not.toHaveBeenCalledWith(expect.anything())
  // The hand trembles
  fire('pointermove', 31, 10)
  vi.advanceTimersByTime(200)
  expect(callback).toHaveBeenLastCalledWith({
    xyz: [30, 10, 0],
    clientX: 30,
    clientY: 10
  })
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'pointerleave']) {
    fire('pointermove', 60, 10)
    vi.advanceTimersByTime(500)
    expect(callback).toHaveBeenLastCalledWith(expect.anything())
    fire(type, 80, 10, { deltaX: 0, deltaY: 1 })
    expect(callback).toHaveBeenLastCalledWith()
    fire('pointerup', 80, 10)
  }
  fire('pointermove', 60, 10, { pointerType: 'touch' })
  vi.advanceTimersByTime(500)
  expect(callback).toHaveBeenLastCalledWith()
  vi.useRealTimers()
})
