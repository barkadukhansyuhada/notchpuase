export const EXPANDED_MIN_HEIGHT = 220;
export const EXPANDED_MAX_HEIGHT = 520;
export const EXPANDED_FALLBACK_HEIGHT = 340;
export const EXPANDED_HEIGHT_DELTA_THRESHOLD_PX = 2;
export const NOTCH_MENU_BAR_THRESHOLD_PX = 32;
export const SIDE_MARGIN_PX = 12;
export const DEFAULT_ESTIMATED_NOTCH_WIDTH_PX = 220;
export const DEFAULT_NOTCH_GAP_PX = 8;

import type { OverlayPosition } from '../../shared/types';

export interface OverlayBoundsInput {
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
  size: { width: number; height: number };
  position: OverlayPosition;
  yOffset: number;
  notchWidthPx?: number;
  notchGapPx?: number;
  /** Absolute horizontal shift in px; positive moves the window right. */
  xOffsetPx?: number;
}

/**
 * Resolve the overlay window bounds for one display, without Electron.
 *
 * `center` keeps the previous behaviour: on a likely-notched display the
 * window starts at the top edge of the display so its concave clip-path can
 * wrap under the physical notch; otherwise it starts below the menu bar.
 *
 * `right` / `left` sit flush beside the notch, level with it: on a
 * likely-notched display the window starts at the top edge of the display
 * (`bounds.y`, same as the notch) and its inner edge is `notchGapPx` from
 * the notch edge, i.e. half the estimated notch width from the display
 * centre. It is NOT parked at the screen edge below the menu bar. On a
 * display with no notch, side positions fall back to the screen edge
 * below the menu bar, since there is no notch to align to. The notch
 * clip-path and notch content offsets in the renderer must also be
 * disabled for these positions (see OverlayApp).
 */
export function resolveOverlayBounds(input: OverlayBoundsInput): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const {
    bounds,
    workArea,
    size,
    position,
    yOffset,
    notchWidthPx = DEFAULT_ESTIMATED_NOTCH_WIDTH_PX,
    notchGapPx = DEFAULT_NOTCH_GAP_PX,
    xOffsetPx = 0,
  } = input;
  const menuBarHeight = Math.max(0, workArea.y - bounds.y);
  const isLikelyNotchedDisplay = menuBarHeight >= NOTCH_MENU_BAR_THRESHOLD_PX;

  let x: number;
  let baselineY: number;

  if (position === 'center') {
    x = bounds.x + (bounds.width - size.width) / 2;
    baselineY = isLikelyNotchedDisplay ? bounds.y : workArea.y;
  } else if (isLikelyNotchedDisplay) {
    // Flush beside the notch, top-aligned with it.
    const centreX = bounds.x + bounds.width / 2;
    const notchHalfWidth = Math.max(0, notchWidthPx) / 2;
    x =
      position === 'right'
        ? centreX + notchHalfWidth + notchGapPx
        : centreX - notchHalfWidth - notchGapPx - size.width;
    baselineY = bounds.y;
  } else {
    x =
      position === 'right'
        ? bounds.x + bounds.width - size.width - SIDE_MARGIN_PX
        : bounds.x + SIDE_MARGIN_PX;
    // No notch to align to: start below the menu bar at the screen edge.
    baselineY = workArea.y;
  }

  const clampedX = Math.max(
    bounds.x,
    Math.min(bounds.x + Math.max(0, bounds.width - size.width), x + xOffsetPx),
  );
  const clampedY = Math.max(bounds.y, baselineY + yOffset);

  return {
    x: Math.round(clampedX),
    y: Math.round(clampedY),
    width: size.width,
    height: size.height,
  };
}

export function normalizeExpandedMeasuredHeight(height: number): number {
  if (!Number.isFinite(height)) {
    return EXPANDED_FALLBACK_HEIGHT;
  }

  return Math.max(EXPANDED_MIN_HEIGHT, Math.min(EXPANDED_MAX_HEIGHT, Math.round(height)));
}

export function shouldApplyExpandedMeasuredHeight(
  previousHeight: number | null,
  nextHeight: number,
): boolean {
  if (previousHeight === null) {
    return true;
  }

  return Math.abs(previousHeight - nextHeight) >= EXPANDED_HEIGHT_DELTA_THRESHOLD_PX;
}
