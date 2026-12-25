import { describe, expect, it } from 'vitest';
import {
  hitTestRects,
  hitTestStroke,
  mergeSelectionRects,
  pageToViewPoint,
  pageToViewRect,
  pointsToSvgPath,
  viewToPagePoint,
  viewToPageRect,
  type PdfRotation,
} from './pdfCoordinates';

describe('pdfCoordinates', () => {
  const rotations: PdfRotation[] = [0, 90, 180, 270];

  it('round-trips points across all rotations', () => {
    for (const rot of rotations) {
      const [vx, vy] = pageToViewPoint(0.2, 0.35, rot);
      const [px, py] = viewToPagePoint(vx, vy, rot);
      expect(px).toBeCloseTo(0.2, 6);
      expect(py).toBeCloseTo(0.35, 6);
    }
  });

  it('round-trips rects across all rotations', () => {
    const rect = { x: 0.12, y: 0.25, w: 0.4, h: 0.08 };
    for (const rot of rotations) {
      const view = pageToViewRect(rect, rot);
      const back = viewToPageRect(view, rot);
      expect(back.x).toBeCloseTo(rect.x, 6);
      expect(back.y).toBeCloseTo(rect.y, 6);
      expect(back.w).toBeCloseTo(rect.w, 6);
      expect(back.h).toBeCloseTo(rect.h, 6);
    }
  });

  it('maps 90-degree clockwise rotation correctly', () => {
    const [vx, vy] = pageToViewPoint(0.1, 0.2, 90);
    expect(vx).toBeCloseTo(0.8, 6);
    expect(vy).toBeCloseTo(0.1, 6);
  });

  it('merges same-line selection rects and keeps separate lines distinct', () => {
    const container = { left: 100, top: 200, width: 500, height: 1000 };
    const merged = mergeSelectionRects(
      [
        { left: 150, top: 300, width: 80, height: 20 },
        { left: 234, top: 301, width: 60, height: 20 },
        { left: 150, top: 340, width: 120, height: 20 },
        { left: 150, top: 340, width: 0, height: 20 },
      ],
      container,
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].x).toBeCloseTo(0.1, 5);
    expect(merged[0].w).toBeCloseTo(0.288, 5);
    expect(merged[1].y).toBeCloseTo(0.14, 5);
    expect(merged[1].w).toBeCloseTo(0.24, 5);
  });

  it('builds smooth SVG paths for single, pair, and multi-point strokes', () => {
    expect(pointsToSvgPath([])).toBe('');
    expect(pointsToSvgPath([[0.1, 0.2]])).toBe('M 100.0 200.0 L 100.0 200.0');
    expect(pointsToSvgPath([[0.1, 0.2], [0.3, 0.4]])).toBe('M 100.0 200.0 L 300.0 400.0');
    const curve = pointsToSvgPath([[0.1, 0.2], [0.2, 0.3], [0.4, 0.2]]);
    expect(curve).toContain('Q 200.0 300.0');
    expect(curve).toMatch(/L 400\.0 200\.0$/);
  });

  it('hit-tests rects and ink strokes', () => {
    expect(hitTestRects([{ x: 0.2, y: 0.3, w: 0.1, h: 0.05 }], 0.25, 0.32)).toBe(true);
    expect(hitTestRects([{ x: 0.2, y: 0.3, w: 0.1, h: 0.05 }], 0.6, 0.6)).toBe(false);
    expect(hitTestStroke([[0.1, 0.1], [0.5, 0.1]], 0.3, 0.11, 0.02)).toBe(true);
    expect(hitTestStroke([[0.1, 0.1], [0.5, 0.1]], 0.3, 0.25, 0.02)).toBe(false);
  });
});
