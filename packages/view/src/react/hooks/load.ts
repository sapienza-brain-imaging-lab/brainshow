import { useMemo } from "react"
import { type BrainDataProps, BrainViewMode, type BrainViewProps } from "#/view"
import type { BrainImage, BrainMesh } from "@brainshow/data"
import {
  useLoadedImages,
  useLoadedMeshes,
  useQueries,
} from "@brainshow/data/react"

const noImages: BrainImage[] = []
const noMeshes: BrainMesh[] = []

export function useLoadData(
  { images = noImages, meshes = noMeshes, fiducials = noMeshes }: BrainDataProps,
  props: BrainViewProps,
) {
  let showMeshes =
    props.view === undefined ||
    props.view > BrainViewMode.Render ||
    (props.view <= 3 &&
      props.meshThicknessOn2D !== undefined &&
      props.meshThicknessOn2D > 0)
  const showLeftMesh = showMeshes && props.view !== BrainViewMode.RightMesh
  const showRightMesh = showMeshes && props.view !== BrainViewMode.LeftMesh

  const leftMeshes = useLoadedMeshes(
    meshes.filter((mesh) => mesh.hemisphere !== "R"),
    showLeftMesh,
  )
  const rightMeshes = useLoadedMeshes(
    meshes.filter((mesh) => mesh.hemisphere !== "L"),
    showRightMesh,
  )
  const allMeshes = useMemo(
    () => leftMeshes.concat(rightMeshes),
    [leftMeshes, rightMeshes],
  )
  const loadedFiducials = useLoadedMeshes(fiducials)
  // Whatever is shown, they also give a surface to the images
  const allSurfaces = useMemo(
    () => allMeshes.concat(loadedFiducials),
    [allMeshes, loadedFiducials],
  )
  const isLoading = useQueries(images).some(({ isPending }) => isPending)
  const loaded = useLoadedImages(images, allSurfaces)
  const hasVolumes = loaded.some((image) => image.getData()?.volume)
  // The other images are not shown alone, while the background is arriving
  const isReady =
    !isLoading ||
    loaded.some((image) => {
      const data = image.getData()
      return data?.volume && data.render.layer === "background"
    })

  const view =
    props.view ??
    (leftMeshes.length > 0 || rightMeshes.length > 0
      ? BrainViewMode.Mesh
      : BrainViewMode.Orthogonal)
  const meshThicknessOn2D =
    view <= BrainViewMode.Orthogonal ? (props.meshThicknessOn2D ?? 0) : 0
  showMeshes =
    view > BrainViewMode.Render || (view <= 3 && meshThicknessOn2D > 0)

  return {
    /** Those that slices and renderings can show: they need a volume */
    volumes:
      isReady && hasVolumes && view <= BrainViewMode.Render ? loaded : noImages,
    fiducials: loadedFiducials,
    images: loaded,
    meshes: showMeshes
      ? showLeftMesh && showRightMesh
        ? leftMeshes.concat(rightMeshes)
        : showLeftMesh
          ? leftMeshes
          : showRightMesh
            ? rightMeshes
            : []
      : [],
    view,
  }
}
