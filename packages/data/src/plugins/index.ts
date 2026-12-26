import type { BrainshowPlugin } from "#/client"
import { openCifti2 } from "./cifti2"
import { openGiftiMesh } from "./giftimesh"
import { openGiftiImage } from "./giftisurface"
import { openNifti } from "./nifti"

/** Volumes: `.nii` */
export const niftiPlugin: BrainshowPlugin = {
  name: "nifti",
  openImage: openNifti,
}

/** Volumes and surfaces together: `.dscalar.nii`, `.dlabel.nii`... */
export const cifti2Plugin: BrainshowPlugin = {
  name: "cifti2",
  openImage: openCifti2,
}

/** Surfaces (`.surf.gii`), and their maps (other `.gii`) */
export const giftiPlugin: BrainshowPlugin = {
  name: "gifti",
  openImage: openGiftiImage,
  openMesh: openGiftiMesh,
}
