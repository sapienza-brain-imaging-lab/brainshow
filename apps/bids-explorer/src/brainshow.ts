/**
 * The page of BrainShow for a dataset or, if there is one, for a scan. The address of
 * the app can be relative to that of this one.
 */
export function getBrainShowUrl(app: string, dataset: string, image?: string) {
  const url = new URL(app, document.baseURI)
  url.search = new URLSearchParams({
    dataset,
    ...(image && { image })
  }).toString()
  return url.href
}
