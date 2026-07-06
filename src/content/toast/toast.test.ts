import { describe, it, expect } from 'vitest';
import { computeToastPosition } from './toast';

const VP = { width: 1000, height: 800 };
const SIZE = { w: 320, h: 120 };

describe('computeToastPosition', () => {
  it('falls back to top-right when there is no anchor', () => {
    const pos = computeToastPosition(null, VP, SIZE);
    expect(pos.top).toBe(12);
    expect(pos.left).toBe(1000 - 320 - 12);
  });

  it('places the toast just below the selection', () => {
    const pos = computeToastPosition({ left: 100, top: 200, bottom: 220 }, VP, SIZE);
    expect(pos.left).toBe(100);
    expect(pos.top).toBe(228); // bottom + 8
  });

  it('flips above when it would overflow the bottom', () => {
    const pos = computeToastPosition({ left: 100, top: 740, bottom: 760 }, VP, SIZE);
    // 760 + 8 + 120 = 888 > 800 - 12 → flip above: 740 - 120 - 8 = 612
    expect(pos.top).toBe(612);
  });

  it('clamps horizontally within the viewport', () => {
    const pos = computeToastPosition({ left: 950, top: 100, bottom: 120 }, VP, SIZE);
    expect(pos.left).toBe(1000 - 320 - 12); // clamped to right margin
  });

  it('never goes past the left margin', () => {
    const pos = computeToastPosition({ left: -50, top: 100, bottom: 120 }, VP, SIZE);
    expect(pos.left).toBe(12);
  });
});
