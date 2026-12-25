export type PdfRotation = 0 | 90 | 180 | 270;

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type NormalizedPoint = [number, number];

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function pageToViewPoint(px: number, py: number, rotation: PdfRotation): NormalizedPoint {
  switch (rotation) {
    case 90:
      return [clamp01(1 - py), clamp01(px)];
    case 180:
      return [clamp01(1 - px), clamp01(1 - py)];
    case 270:
      return [clamp01(py), clamp01(1 - px)];
    default:
      return [clamp01(px), clamp01(py)];
  }
}

export function viewToPagePoint(vx: number, vy: number, rotation: PdfRotation): NormalizedPoint {
  switch (rotation) {
    case 90:
      return [clamp01(vy), clamp01(1 - vx)];
    case 180:
      return [clamp01(1 - vx), clamp01(1 - vy)];
    case 270:
      return [clamp01(1 - vy), clamp01(vx)];
    default:
      return [clamp01(vx), clamp01(vy)];
  }
}

function normalizeCorners(a: NormalizedPoint, b: NormalizedPoint): NormalizedRect {
  const x1 = Math.min(a[0], b[0]);
  const x2 = Math.max(a[0], b[0]);
  const y1 = Math.min(a[1], b[1]);
  const y2 = Math.max(a[1], b[1]);
  return { x: clamp01(x1), y: clamp01(y1), w: clamp01(x2 - x1), h: clamp01(y2 - y1) };
}

export function pageToViewRect(rect: NormalizedRect, rotation: PdfRotation): NormalizedRect {
  const a = pageToViewPoint(rect.x, rect.y, rotation);
  const b = pageToViewPoint(rect.x + rect.w, rect.y + rect.h, rotation);
  return normalizeCorners(a, b);
}

export function viewToPageRect(rect: NormalizedRect, rotation: PdfRotation): NormalizedRect {
  const a = viewToPagePoint(rect.x, rect.y, rotation);
  const b = viewToPagePoint(rect.x + rect.w, rect.y + rect.h, rotation);
  return normalizeCorners(a, b);
}

export function mergeSelectionRects(clientRects: RectLike[], containerRect: RectLike): NormalizedRect[] {
  if (containerRect.width <= 0 || containerRect.height <= 0) return [];
  const normalized: NormalizedRect[] = [];
  for (const r of clientRects) {
    if (r.width <= 0.5 || r.height <= 0.5) continue;
    const left = clamp01((r.left - containerRect.left) / containerRect.width);
    const top = clamp01((r.top - containerRect.top) / containerRect.height);
    const right = clamp01((r.left + r.width - containerRect.left) / containerRect.width);
    const bottom = clamp01((r.top + r.height - containerRect.top) / containerRect.height);
    const w = right - left;
    const h = bottom - top;
    if (w > 0.001 && h > 0.001) normalized.push({ x: left, y: top, w, h });
  }
  if (normalized.length <= 1) return normalized;

  normalized.sort((a, b) => (Math.abs(a.y - b.y) > 0.006 ? a.y - b.y : a.x - b.x));

  const merged: NormalizedRect[] = [{ ...normalized[0] }];
  for (let i = 1; i < normalized.length; i++) {
    const cur = normalized[i];
    const prev = merged[merged.length - 1];
    const overlapY = Math.min(prev.y + prev.h, cur.y + cur.h) - Math.max(prev.y, cur.y);
    const minH = Math.min(prev.h, cur.h);
    const sameLine = minH > 0 && overlapY / minH > 0.45;
    const gapX = cur.x - (prev.x + prev.w);
    if (sameLine && gapX < 0.025 && cur.x + cur.w >= prev.x - 0.025) {
      const x1 = Math.min(prev.x, cur.x);
      const y1 = Math.min(prev.y, cur.y);
      const x2 = Math.max(prev.x + prev.w, cur.x + cur.w);
      const y2 = Math.max(prev.y + prev.h, cur.y + cur.h);
      prev.x = x1;
      prev.y = y1;
      prev.w = x2 - x1;
      prev.h = y2 - y1;
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

export function pointsToSvgPath(points: NormalizedPoint[], scale = 1000): string {
  if (!points.length) return '';
  const fmt = (n: number) => (n * scale).toFixed(1);
  if (points.length === 1) {
    const [x, y] = points[0];
    return `M ${fmt(x)} ${fmt(y)} L ${fmt(x)} ${fmt(y)}`;
  }
  if (points.length === 2) {
    return `M ${fmt(points[0][0])} ${fmt(points[0][1])} L ${fmt(points[1][0])} ${fmt(points[1][1])}`;
  }
  let d = `M ${fmt(points[0][0])} ${fmt(points[0][1])}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    const mx = (x + nx) / 2;
    const my = (y + ny) / 2;
    d += ` Q ${fmt(x)} ${fmt(y)} ${fmt(mx)} ${fmt(my)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${fmt(last[0])} ${fmt(last[1])}`;
  return d;
}

export function hitTestRects(rects: NormalizedRect[], vx: number, vy: number, padding = 0.004): boolean {
  return rects.some(
    r => vx >= r.x - padding && vx <= r.x + r.w + padding && vy >= r.y - padding && vy <= r.y + r.h + padding,
  );
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function hitTestStroke(points: NormalizedPoint[], vx: number, vy: number, radius = 0.018): boolean {
  if (!points.length) return false;
  if (points.length === 1) return Math.hypot(vx - points[0][0], vy - points[0][1]) <= radius;
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[i + 1];
    if (distToSegment(vx, vy, ax, ay, bx, by) <= radius) return true;
  }
  return false;
}
