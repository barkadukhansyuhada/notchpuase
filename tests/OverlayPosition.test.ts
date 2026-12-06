import { describe, expect, it } from 'vitest';
import { resolveOverlayBounds } from '../src/main/windows/overlaySizing';

// 14" MacBook Pro-like display: 1512x982, menu bar 32px tall (notch-like).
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

  it('places the overlay on the right side, below the menu bar, not under the notch', () => {
    const bounds = resolveOverlayBounds({
      ...NOTCHED,
      size: COLLAPSED,
      position: 'right',
      yOffset: 0,
    });
    // Right edge, 12px margin; top at the menu-bar bottom, so the centre
    // of the screen (browser address bar) is left uncovered.
    expect(bounds).toEqual({ x: 1180, y: 32, width: 320, height: 59 });
  });

  it('places the overlay on the left side, below the menu bar', () => {
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: COLLAPSED, position: 'left', yOffset: 0 }),
    ).toEqual({ x: 12, y: 32, width: 320, height: 59 });
  });

  it('applies yOffset on top of the menu-bar baseline for side positions', () => {
    expect(
      resolveOverlayBounds({ ...NOTCHED, size: COLLAPSED, position: 'right', yOffset: 10 }),
    ).toEqual({ x: 1180, y: 42, width: 320, height: 59 });
  });

  it('keeps the expanded panel inside the display on the right side', () => {
    const bounds = resolveOverlayBounds({
      ...NOTCHED,
      size: { width: 320, height: 340 },
      position: 'right',
      yOffset: 0,
    });
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(NOTCHED.bounds.width);
    expect(bounds.y).toBe(32);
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
