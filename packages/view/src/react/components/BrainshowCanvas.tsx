import type { Property } from "csstype"
import {
  forwardRef,
  type PropsWithChildren,
  type ReactNode,
  useMemo,
} from "react"

export type BrainshowCanvasProps = {
  padding?: number
  width?: Property.Width
  height?: Property.Width
  backgroundColor?: Property.BackgroundColor
  cursor?: Property.Cursor
  border?: Property.Border
  visible?: boolean
  placeholder?: ReactNode
}

export const BrainshowCanvas = forwardRef<
  HTMLCanvasElement,
  PropsWithChildren<BrainshowCanvasProps>
>(
  (
    {
      padding = 4,
      width = "100%",
      height = "100%",
      cursor = "crosshair",
      backgroundColor = "black",
      border,
      visible = true,
      placeholder = null,
      children,
    },
    canvasRef,
  ) => {
    const divStyle = useMemo(
      () => ({
        padding,
        width,
        height,
        minHeight: height,
        fontFamily: "system-ui, Arial, Helvetica, sans-serif",
        position: "relative" as const,
        border,
      }),
      [padding, width, height, border],
    )

    const canvasStyle = useMemo(
      () =>
        ({
          cursor,
          visibility: visible ? "visible" : "hidden",
          backgroundColor,
          // It takes the focus at each click
          outline: "none",
        }) as const,
      [cursor, visible, backgroundColor],
    )

    const placeholderStyle = useMemo(
      () =>
        ({
          position: "absolute" as const,
          top: "0",
          left: "0",
          bottom: "0",
          right: "0",
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          visibility: visible ? "hidden" : "visible",
        }) as const,
      [visible],
    )

    return (
      <div style={divStyle}>
        <canvas style={canvasStyle} ref={canvasRef} />
        <div style={placeholderStyle}>{placeholder}</div>
        <div style={{ display: "none" }}>{children}</div>
      </div>
    )
  },
)
BrainshowCanvas.displayName = "BrainshowCanvas"
