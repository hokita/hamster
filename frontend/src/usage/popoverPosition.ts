const POPOVER_WIDTH_PX = 384
const GAP_PX = 8
const EDGE_MARGIN_PX = 8

export function popoverPosition(
  anchor: { bottom: number; right: number },
  viewportWidth: number
): { top: number; right: number } {
  const alignedRight = viewportWidth - anchor.right
  const furthestRight = viewportWidth - POPOVER_WIDTH_PX - EDGE_MARGIN_PX
  return {
    top: anchor.bottom + GAP_PX,
    right: Math.max(EDGE_MARGIN_PX, Math.min(alignedRight, furthestRight)),
  }
}
