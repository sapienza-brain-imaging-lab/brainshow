import type { BidsFile, ScanLayer } from '../../shared'

/** The kinds of images that are not drawn below the others, by suffix */
const layers: Record<string, ScanLayer | undefined> = {
  mask: 'region',
  probseg: 'region',
  boldmap: 'overlay'
}

/** How an image is shown, according to the name of its file */
export function getLayer({
  suffix,
  extension
}: Pick<BidsFile, 'suffix' | 'extension'>): ScanLayer {
  // Files that define their own labels, whatever their suffix
  if (/(^|\.)(dlabel\.nii|label\.gii)$/.test(extension)) return 'atlas'
  if (suffix === 'dseg' && extension === 'nii') return 'atlas'
  return layers[suffix] ?? 'background'
}
