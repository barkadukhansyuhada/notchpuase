import { describe, expect, it } from 'vitest';
import { resolveOverlayBounds } from '../src/main/windows/overlaySizing';

// 14" MacBook Pro-like display: 1512x982, menu bar 32px tall (notch-like).
// Notch assumed centred, 220px wide, so its edges are at x=646 and x=866.
const NOTCHED = {
  bounds: { x: 0, y: 0, width: 1512, height: 982 },
  workArea: { x: 0, y: 32, width: 1512, height: 950 },
};
const COLLAPSED = { width: 320, height: 59 };

describe('resolveOverlayBounds', () => {
  it('centres below the notch on a notched display (previous behaviour)', () => {
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: COLLAPSED, position: 'center', yOffset: 0 }),
    ).toEqual({ x: 596, y: 0, width: 320, height: 59 });
  });

  it('places the overlay flush beside the notch on the right, level with it', () => {
    const bounds = resolveOverlayBounds({
      ...NOTCHED,
      size: COLLAPSED,
      position: 'right',
      yOffset: 0,
    });
    // Inner (left) edge at the notch right edge (866) + 8px gap = 874;
    // top at the display top, level with the notch — NOT at the screen
    // edge below the menu bar.
    expect(bounds).toEqual({ x: 874, y: 0, width: 320, height: 59 });
  });

  it('places the overlay flush beside the notch on the left, level with it', () => {
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: COLLAPSED, position: 'left', yOffset: 0 }),
    ).toEqual({ x: 318, y: 0, width: 320, height: 59 });
  });

  it('honours a custom notch width and gap', () => {
    expect(
      resolveOverlayBounds({
        ...NOTCHED,
        size: COLLAPSED,
        position: 'right',
        yOffset: 0,
        notchWidthPx: 200,
        notchGapPx: 4,
      }),
    ).toEqual({ x: 860, y: 0, width: 320, height: 59 });
  });

  it('shifts the window by xOffsetPx, positive to the right, on either side', () => {
    expect(
      resolveOverlayBounds({
        ...NOTCHED,
        size: COLLAPSED,
        position: 'right',
        yOffset: 0,
        xOffsetPx: -20,
      }),
    ).toEqual({ x: 854, y: 0, width: 320, height: 59 });
    expect(
      resolveOverlayBounds({
        ...NOTCHED,
        size: COLLAPSED,
        position: 'left',
        yOffset: 0,
        xOffsetPx: -20,
      }),
    ).toEqual({ x: 298, y: 0, width: 320, height: 59 });
  });

  it('places split segments flush on both sides of the notch, level with it', () => {
    // Split mode calls resolveOverlayBounds once per window, with the
    // segment size and that window's side. Segment 210px, notch 220px.
    const segment = { width: 210, height: 59 };
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: segment, position: 'left', yOffset: 0 }),
    ).toEqual({ x: 428, y: 0, width: 210, height: 59 });
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: segment, position: 'right', yOffset: 0 }),
    ).toEqual({ x: 874, y: 0, width: 210, height: 59 });
    // The two segments do not overlap the notch (646..866) or each other.
    const left = resolveOverlayBounds({ ...NOTCHED, size: segment, position: 'left', yOffset: 0 });
    const right = resolveOverlayBounds({
      ...NOTCHED,
      size: segment,
      position: 'right',
      yOffset: 0,
    });
    expect(left.x + left.width).toBe(638);
    expect(right.x).toBe(874);
  });

  it('applies yOffset on top of the notch baseline for side positions', () => {
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: COLLAPSED, position: 'right', yOffset: 10 }),
    ).toEqual({ x: 874, y: 10, width: 320, height: 59 });
  });

  it('keeps the expanded panel inside the display on the right of the notch', () => {
    const bounds = resolveOverlayBounds({
      ...NOTCHED,
      size: { width: 320, height: 340 },
      position: 'right',
      yOffset: 0,
    });
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(NOTCHED.bounds.width);
    expect(bounds.y).toBe(0);
  });

  it('falls back to the screen edge below the menu bar when there is no notch', () => {
    const plain = {
      bounds: { x: 0, y: 0, width: 1512, height: 982 },
      workArea: { x: 0, y: 24, width: 1512, height: 958 },
    };
    expect(
      resolveOverlayBounds({ ...plain, size: COLLAPSED, position: 'right', yOffset: 0 }),
    ).toEqual({ x: 1180, y: 24, width: 320, height: 59 });
    expect(
      resolveOverlayBounds({ ...plain, size: COLLAPSED, position: 'left', yOffset: 0 }),
    ).toEqual({ x: 12, y: 24, width: 320, height: 59 });
  });

  it('clamps a side position that would overflow a narrow display', () => {
    const narrow = {
      bounds: { x: 0, y: 0, width: 300, height: 600 },
      workArea: { x: 0, y: 24, width: 300, height: 576 },
    };
    const bounds = resolveOverlayBounds({
      ...narrow,
      size: COLLAPSED,
      position: 'right',
      yOffset: 0,
    });
    expect(bounds.x).toBe(0);
    expect(bounds.y).toBe(24);
  });
});
