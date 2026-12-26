import { useMemo } from "react"
import type { BrainImage } from "#/images"
import type { BrainMesh } from "#/meshes"
import { useLoadedQueries, useQueriesResults, useQueryResult } from "./queries"

export function useLoadedImages(
  images: BrainImage[],
  meshes: BrainMesh[] = [],
  enabled: boolean = true,
) {
  const loadedImages = useLoadedQueries(images, enabled)
  const meshData = useMeshesData(meshes, enabled)
  return useMemo(() => {
    loadedImages.forEach((image) => {
      image.addMesh(...meshData)
    })
    return loadedImages
  }, [loadedImages, meshData])
}

export function useImageData(
  image: BrainImage,
  meshes: BrainMesh[] = [],
  enabled: boolean = true,
) {
  const imageData = useQueryResult(image, enabled)
  const meshData = useMeshesData(meshes, enabled)
  return useMemo(() => {
    imageData?.image.addMesh(...meshData)
    return imageData
  }, [imageData, meshData])
}

export function useImagesData(
  images: BrainImage[],
  meshes: BrainMesh[] = [],
  enabled: boolean = true,
) {
  const imageData = useQueriesResults(images, enabled)
  const meshData = useMeshesData(meshes, enabled)
  return useMemo(() => {
    imageData.forEach((data) => {
      data.image.addMesh(...meshData)
    })
    return imageData
  }, [imageData, meshData])
}

export function useLoadedMeshes(meshes: BrainMesh[], enabled: boolean = true) {
  return useLoadedQueries(meshes, enabled)
}

export function useMeshesData(meshes: BrainMesh[], enabled: boolean = true) {
  return useQueriesResults(meshes, enabled)
}
