/**
 * Free-form board items that live on a mind map's canvas next to the tree: shapes (sticky notes,
 * rectangles, ellipses, diamonds, plain text) and arrows connecting any two items (shapes or tree
 * nodes). They are stored as rows of the same `mind_nodes` table, told apart by `kind`, so they sync
 * without a server change.
 */

export const SHAPES = ["sticky", "rect", "round", "ellipse", "diamond", "text"] as const;
export type ShapeKind = (typeof SHAPES)[number];

export const SHAPE_COLORS = ["yellow", "orange", "green", "teal", "blue", "purple", "pink", "red", "gray", "white"] as const;
export type ShapeColor = (typeof SHAPE_COLORS)[number];

export const FONTS = ["sans", "serif", "mono", "hand", "round"] as const;
export type FontId = (typeof FONTS)[number];

export const FONT_SIZES = [12, 14, 16, 20, 24, 32, 48, 64] as const;
export const MIN_FONT = 8;
export const MAX_FONT = 120;
export const clampFont = (n: number) => Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(n)));

export const ARROWS = ["end", "both", "none"] as const;
export type ArrowStyle = (typeof ARROWS)[number];

export const MIN_SHAPE = { w: 40, h: 28 };
export const MAX_SHAPE = 4000;
export const MAX_SHAPE_TEXT = 2000;

export const SHAPE_DEFAULT_SIZE: Record<ShapeKind, { w: number; h: number }> = {
  sticky: { w: 180, h: 180 },
  rect: { w: 200, h: 110 },
  round: { w: 200, h: 110 },
  ellipse: { w: 180, h: 120 },
  diamond: { w: 190, h: 140 },
  text: { w: 220, h: 40 },
};

export const SHAPE_DEFAULT_COLOR: Record<ShapeKind, ShapeColor> = {
  sticky: "yellow", rect: "blue", round: "teal", ellipse: "purple", diamond: "orange", text: "white",
};

export interface BoardShape {
  id: string;
  mapId: string;
  kind: "shape";
  shape: ShapeKind;
  /** Centre in map coordinates (the mind map's root sits at 0,0). */
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: ShapeColor;
  fontFamily: FontId | null;
  fontSize: number | null;
  /** Stacking order; higher is in front. */
  z: number;
}

export interface BoardLink {
  id: string;
  mapId: string;
  kind: "link";
  fromId: string;
  toId: string;
  text: string;
  color: ShapeColor | null;
  arrow: ArrowStyle;
  dashed: boolean;
}

export type BoardItem = BoardShape | BoardLink;

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** What a stored row is. Rows without a kind are mind map (tree) nodes. */
export function rowKind(r: Record<string, unknown>): "node" | "shape" | "link" {
  return r.kind === "shape" ? "shape" : r.kind === "link" ? "link" : "node";
}

export const parseFont = (v: unknown): FontId | null => (FONTS.includes(v as FontId) ? (v as FontId) : null);
export const parseFontSize = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? clampFont(v) : null);

/** Reads a stored row as a shape, repairing anything out of range (it may come from another device). */
export function parseShape(r: Record<string, unknown>): BoardShape | null {
  if (rowKind(r) !== "shape" || typeof r.id !== "string") return null;
  const shape = oneOf(SHAPES, r.shape, "rect");
  const def = SHAPE_DEFAULT_SIZE[shape];
  return {
    id: r.id,
    mapId: String(r.mapId ?? ""),
    kind: "shape",
    shape,
    x: clamp(num(r.x, 0), -1e6, 1e6),
    y: clamp(num(r.y, 0), -1e6, 1e6),
    w: clamp(num(r.w, def.w), MIN_SHAPE.w, MAX_SHAPE),
    h: clamp(num(r.h, def.h), MIN_SHAPE.h, MAX_SHAPE),
    text: typeof r.text === "string" ? r.text.slice(0, MAX_SHAPE_TEXT) : "",
    color: oneOf(SHAPE_COLORS, r.color, SHAPE_DEFAULT_COLOR[shape]),
    fontFamily: parseFont(r.fontFamily),
    fontSize: parseFontSize(r.fontSize),
    z: num(r.z, 0),
  };
}

export function parseLink(r: Record<string, unknown>): BoardLink | null {
  if (rowKind(r) !== "link" || typeof r.id !== "string" || typeof r.fromId !== "string" || typeof r.toId !== "string") return null;
  if (r.fromId === r.toId) return null;
  return {
    id: r.id,
    mapId: String(r.mapId ?? ""),
    kind: "link",
    fromId: r.fromId,
    toId: r.toId,
    text: typeof r.text === "string" ? r.text.slice(0, MAX_SHAPE_TEXT) : "",
    color: SHAPE_COLORS.includes(r.color as ShapeColor) ? (r.color as ShapeColor) : null,
    arrow: oneOf(ARROWS, r.arrow, "end"),
    dashed: Boolean(r.dashed),
  };
}

export interface Box {
  x: number; // centre
  y: number;
  w: number;
  h: number;
  /** Outline used to find where an arrow touches the item. */
  outline: "rect" | "ellipse" | "diamond";
}

export const outlineOf = (shape: ShapeKind): Box["outline"] => (shape === "ellipse" ? "ellipse" : shape === "diamond" ? "diamond" : "rect");

/** The point on the box's outline in the direction of `toward`, pushed out by `gap`. */
export function boundaryPoint(b: Box, toward: { x: number; y: number }, gap = 0): { x: number; y: number } {
  const dx = toward.x - b.x;
  const dy = toward.y - b.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: b.x, y: b.y };
  const hw = b.w / 2, hh = b.h / 2;
  let t: number; // multiple of (dx, dy) that reaches the outline
  if (b.outline === "ellipse") t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  else if (b.outline === "diamond") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  const g = gap / len;
  return { x: b.x + dx * (t + g), y: b.y + dy * (t + g) };
}

/** Where an arrow between two boxes starts and ends (on their outlines). Null if they overlap. */
export function linkEnds(a: Box, b: Box, gap = 4): { x1: number; y1: number; x2: number; y2: number } | null {
  const s = boundaryPoint(a, b, gap);
  const e = boundaryPoint(b, a, gap);
  // overlapping boxes: the ends would cross over, so there is nothing sensible to draw
  if ((e.x - s.x) * (b.x - a.x) + (e.y - s.y) * (b.y - a.y) <= 0) return null;
  return { x1: s.x, y1: s.y, x2: e.x, y2: e.y };
}

/** Triangle for an arrow head at (x2,y2) pointing away from (x1,y1). */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, size = 12): string {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const bx = x2 - ux * size, by = y2 - uy * size;
  const px = -uy * size * 0.5, py = ux * size * 0.5;
  return `${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`;
}

/** Is the point inside the item's outline (with a little slack)? */
export function hitBox(b: Box, p: { x: number; y: number }, slack = 4): boolean {
  const dx = Math.abs(p.x - b.x), dy = Math.abs(p.y - b.y);
  const hw = b.w / 2 + slack, hh = b.h / 2 + slack;
  if (b.outline === "ellipse") return (dx * dx) / (hw * hw) + (dy * dy) / (hh * hh) <= 1;
  if (b.outline === "diamond") return dx / hw + dy / hh <= 1;
  return dx <= hw && dy <= hh;
}

/** New centre and size when a corner handle is dragged by (dx, dy) in map units. */
export function resizeBox(
  box: { x: number; y: number; w: number; h: number },
  handle: "nw" | "ne" | "sw" | "se",
  dx: number,
  dy: number,
): { x: number; y: number; w: number; h: number } {
  const sx = handle === "ne" || handle === "se" ? 1 : -1;
  const sy = handle === "sw" || handle === "se" ? 1 : -1;
  const w = clamp(box.w + sx * dx, MIN_SHAPE.w, MAX_SHAPE);
  const h = clamp(box.h + sy * dy, MIN_SHAPE.h, MAX_SHAPE);
  // the opposite corner stays where it was
  return { x: box.x + (sx * (w - box.w)) / 2, y: box.y + (sy * (h - box.h)) / 2, w, h };
}

/** Links that touch any of the given item ids (to delete together with them). */
export function linksTouching(links: readonly BoardLink[], ids: ReadonlySet<string>): BoardLink[] {
  return links.filter((l) => ids.has(l.fromId) || ids.has(l.toId));
}
