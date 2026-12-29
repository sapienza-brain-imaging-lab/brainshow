/**
 * The page of BrainShow for a dataset: "image" is shown at first, and the maps in its
 * menus are those of "derivative" and "result". The address of the app can be relative
 * to that of this one.
 */
export function getBrainShowUrl(
  app: string,
  dataset: string,
  options: { image?: string; derivative?: string; result?: string } = {}
) {
  const url = new URL(app, document.baseURI)
  url.search = new URLSearchParams({
    dataset,
    ...options
  }).toString()
  return url.href
}
