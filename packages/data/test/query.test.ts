import { QueryObserver } from "@tanstack/query-core"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { BrainshowClientImpl } from "#/client/client"
import { Query } from "#/core"

const client = new BrainshowClientImpl({ plugins: [] })
const { queryClient } = client

const minutes = (value: number) =>
  vi.advanceTimersByTimeAsync(value * 60 * 1000)

beforeEach(() => {
  vi.useFakeTimers()
  // The default in browsers: elsewhere, data are never removed
  const { queries } = queryClient.getDefaultOptions()
  queryClient.setDefaultOptions({ queries: { ...queries, gcTime: 300_000 } })
})

afterEach(() => {
  queryClient.clear()
  vi.useRealTimers()
})

test("keeps the parent as long as a dependent query is used", async () => {
  const loadFile = vi.fn(async () => ({ size: 1 }))
  const file = new Query(client, ["file"], loadFile)
  const image = new Query(client, ["image"], async () => ({ color: "gray" }), file)
  const observer = new QueryObserver(queryClient, image.queryParams)
  const stop = observer.subscribe(() => {})
  await minutes(60)
  expect(file.loaded).toBe(true)
  image.setData({ color: "yellow" })
  expect(image.getData()).toEqual({ color: "yellow" })
  await image.refetch()
  expect(loadFile).toHaveBeenCalledTimes(1)

  stop()
  await minutes(11)
  expect([image.loaded, file.loaded]).toEqual([false, false])
})
