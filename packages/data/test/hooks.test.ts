import { beforeEach, expect, test, vi } from 'vitest'
import { BrainshowClientImpl } from '#/client/client'
import {
  getDefaultRenderOptions,
  ImageDataType,
  type ImageLoadHook,
  type ImageOptions,
  type ImageOpener,
  type Threshold
} from '../src'

vi.stubGlobal('window', globalThis)

const openImage: ImageOpener = (file) => {
  if (!file.extension.startsWith('hook')) return
  return () => ({
    dataType: ImageDataType.FLOAT32,
    numFrames: 1,
    volume: {
      dims: [2, 2, 2],
      pixdims: [1, 1, 1],
      affine: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      loadData: async (_frame, output = new Float32Array(8)) =>
        output.fill(2.5)
    },
    surface: {},
    colormapLabel:
      file.extension === 'hook.atlas'
        ? { R: [0, 9], G: [0, 9], B: [0, 9], I: [0, 1], labels: ['', 'a'] }
        : undefined
  })
}

let count = 0
const open = (options: ImageOptions = {}, extension = 'hook') => {
  const name = `${count++}.${extension}`
  return client.openImage({ name, url: name, ...options })
}
const getRender = async (options?: ImageOptions, extension?: string) =>
  (await open(options, extension).load()).render

let client: BrainshowClientImpl
const register = (...imageLoadHooks: ImageLoadHook[]) => {
  const plugins = [{ name: 'test', openImage }]
  client = new BrainshowClientImpl({ plugins, imageLoadHooks })
}
beforeEach(() => register())

test('the default layer depends on the image', async () => {
  expect(await getRender()).toEqual(getDefaultRenderOptions('background'))
  expect(await getRender({}, 'hook.atlas')).toEqual(
    getDefaultRenderOptions('region', true)
  )
})

test('the options of the hooks prevail, the last ones first', async () => {
  register(
    async () => ({ layer: 'overlay', colormap: 'cool', opacity: 0.5 }),
    ({ render }) => ({ layer: render.layer, opacity: 0.2 }) as never
  )
  const render = { layer: 'overlay', opacity: 0.8, alphaGradient: true } as const
  expect(await getRender({ render })).toEqual({
    ...getDefaultRenderOptions('overlay'),
    colormap: 'cool',
    opacity: 0.2,
    alphaGradient: true
  })
})

test('hooks can move maps to another layer, with its default options', async () => {
  const hook = vi.fn<ImageLoadHook>(() => ({ layer: 'region', atlas: false }))
  register(hook)
  const render = { layer: 'overlay', opacity: 0.5 } as const
  expect(await getRender({ render })).toEqual(getDefaultRenderOptions('region'))
  expect(hook.mock.calls[0]![0]).toMatchObject({
    render: { ...getDefaultRenderOptions('overlay'), opacity: 0.5 },
    requested: render
  })
})

test('nobody can change whether an image is an atlas', async () => {
  const wrong = [
    [{ layer: 'region', atlas: true }, 'hook', /no labels/],
    [{ layer: 'region', atlas: false }, 'hook.atlas', /has labels/],
    [{ layer: 'overlay' }, 'hook.atlas', /overlay/]
  ] as const
  for (const [render, extension, message] of wrong) {
    register()
    await expect(open({ render }, extension).load()).rejects.toThrow(message)
    register(() => render)
    await expect(open({}, extension).load()).rejects.toThrow(message)
  }
})

test('plugins receive the options, and can replace them', async () => {
  const received: unknown[] = []
  const plugin = {
    name: 'test',
    openImage: ((file) => async (options, loaders) => {
      received.push(options.render)
      const contents = await openImage(file)!(options, loaders)
      return { ...contents, render: { layer: 'overlay', opacity: 0.3 } }
    }) as ImageOpener
  }
  client = new BrainshowClientImpl({ plugins: [plugin] })
  const render = { layer: 'background' } as const
  expect(await getRender({ render })).toEqual({
    ...getDefaultRenderOptions('overlay'),
    opacity: 0.3
  })
  expect(received).toEqual([render])
})

test('a file cannot be opened again in another layer', async () => {
  register(({ file }) => (file.name === 'moved' ? { layer: 'overlay' } : undefined))
  const openIn = (name: string, layer?: 'background' | 'overlay') =>
    client.openImage({
      name: `${name}.hook`,
      url: `${name}.hook`,
      render: layer && { layer }
    })
  // Whichever is loaded first, and even if the first one did not tell
  const any = openIn('a')
  const overlay = openIn('a', 'overlay')
  expect(() => openIn('a', 'background')).toThrow(/clone/)
  expect((await any.load()).render.layer).toBe('overlay')
  expect((await overlay.load()).render.layer).toBe('overlay')

  await openIn('b').load()
  openIn('b', 'background')
  expect(() => openIn('b', 'overlay')).toThrow(/clone/)

  // Both the layer that was requested and the one that was given
  await openIn('moved', 'background').load()
  openIn('moved', 'background')
  openIn('moved', 'overlay')
})

test('clones prevail over the hooks, even before loading the image', async () => {
  register(() => ({ layer: 'overlay', opacity: 0.5 }))
  const image = open()
  const clone = image.clone({ layer: 'region', atlas: false })
  expect((await clone.load()).render).toEqual(getDefaultRenderOptions('region'))
  expect((await image.load()).render.layer).toBe('overlay')
  const again = image.clone().clone({ layer: 'overlay', colormap: 'cool' })
  expect((await again.load()).render).toMatchObject({
    opacity: 0.5,
    colormap: 'cool'
  })
})

test('the thresholds of the hook are applied before the image is shown', async () => {
  register(() => ({ layer: 'overlay', threshold: { heightThreshold: 3 } }))
  const { volume } = await open().load()
  expect(volume!.data.values.every(Number.isNaN)).toBe(true)
})

test('hooks run once for each time a file is read', async () => {
  const hook = vi.fn<ImageLoadHook>()
  register(hook)
  const image = open()
  await image.load()
  await image.clone().load()
  expect(hook).toHaveBeenCalledTimes(1)
  client.queryClient.removeQueries({ queryKey: image.parent!.queryParams.queryKey })
  await image.load()
  expect(hook).toHaveBeenCalledTimes(2)
})

test('the layer can only change in a clone', async () => {
  const image = open({ render: { layer: 'overlay', opacity: 0.5 } })
  const data = await image.load()
  expect(() =>
    data.setRenderOptions(getDefaultRenderOptions('region'))
  ).toThrow(/clone/)
  const { render } = await image.clone({ layer: 'region', atlas: false }).load()
  expect(render).toEqual(getDefaultRenderOptions('region'))
  expect(await image.clone({ layer: 'overlay', colormap: 'cool' }).load()).toMatchObject({
    render: { layer: 'overlay', opacity: 0.5, colormap: 'cool' }
  })
})

test('hooks can replace the thresholder of an image', async () => {
  const seen: unknown[] = []
  register(
    (image) => {
      seen.push(image.thresholder)
      if (image.file.name === 'plain') return
      image.thresholder = {
        ...image.thresholder,
        heightThresholdChanged: () => true,
        extentThresholdChanged: () => false,
        mapThresholder: () => ({
          computeHeightThreshold: (_, { heightThreshold = 0 }: Threshold) =>
            heightThreshold * 2,
          computeExtentThreshold: () => 0
        })
      }
    },
    (image) => {
      seen.push(image.thresholder)
    }
  )
  const render = { layer: 'overlay', threshold: { heightThreshold: 2 } } as const
  const load = async (name: string) =>
    (await client.openImage({ name: `${name}.hook`, url: `${name}.hook`, render }).load())
      .volume!.heightThreshold
  expect(await load('special')).toBe(4)
  // The following hooks find it
  expect(seen[1]).not.toBe(seen[0])
  expect(await load('plain')).toBe(2)
  expect(seen[3]).toBe(seen[2])
})
