/**
 * Free-form board items that live on a mind map's canvas next to the tree: shapes (sticky notes,
 * rectangles, ellipses, diamonds, plain text) and arrows connecting any two items (shapes or tree
 * nodes). They are stored as rows of the same `mind_nodes` table, told apart by `kind`, so they sync
 * without a server change.
 */

export const SHAPES = [
  "sticky", "rect", "round", "ellipse", "diamond", "text",
  "triangle", "hexagon", "star", "parallelogram", "bubble", "blockArrow", "cylinder",
  "frame", "image", "ink", "stamp", "table", "comment",
] as const;
export type ShapeKind = (typeof SHAPES)[number];
/** Shapes drawn as an outline (an SVG path) with text inside. */
export const GEO_SHAPES = ["rect", "round", "ellipse", "diamond", "triangle", "hexagon", "star", "parallelogram", "bubble", "blockArrow", "cylinder"] as const;
export type GeoShape = (typeof GEO_SHAPES)[number];
export const isGeo = (k: ShapeKind): k is GeoShape => (GEO_SHAPES as readonly string[]).includes(k);
/** Items whose text the user types into (images, drawings and stamps have none; a frame's text is its title). */
export const hasText = (k: ShapeKind) => k !== "image" && k !== "ink" && k !== "stamp" && k !== "table" && k !== "comment";
/** Items that can be turned (frames stay square to the board so their contents stay inside). */
export const canRotate = (k: ShapeKind) => k !== "frame" && k !== "comment";
/** Items that keep their proportions when resized. */
export const keepsAspect = (k: ShapeKind) => k === "image" || k === "stamp";

export const SHAPE_COLORS = ["yellow", "orange", "green", "teal", "blue", "purple", "pink", "red", "gray", "white"] as const;
export type ShapeColor = (typeof SHAPE_COLORS)[number];

export const FONTS = ["sans", "serif", "mono", "hand", "round"] as const;
export type FontId = (typeof FONTS)[number];

export const FONT_SIZES = [12, 14, 16, 20, 24, 32, 48, 64] as const;
export const MIN_FONT = 8;
export const MAX_FONT = 120;
export const clampFont = (n: number) => Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(n)));

export const ARROWS = ["end", "both", "start", "none"] as const;
export type ArrowStyle = (typeof ARROWS)[number];
export const ROUTES = ["straight", "elbow", "curved"] as const;
export type Route = (typeof ROUTES)[number];

export const FILLS = ["tint", "solid", "none"] as const;
export type FillMode = (typeof FILLS)[number];
export const STROKE_STYLES = ["solid", "dashed", "dotted"] as const;
export type StrokeStyle = (typeof STROKE_STYLES)[number];
export const ALIGNS = ["left", "center", "right"] as const;
export type TextAlign = (typeof ALIGNS)[number];
export const VALIGNS = ["top", "middle", "bottom"] as const;
export type VAlign = (typeof VALIGNS)[number];
export const BRUSHES = ["pen", "marker"] as const;
export type Brush = (typeof BRUSHES)[number];
export const STAMPS = ["👍", "❤️", "⭐", "✅", "❌", "❓", "💡", "🔥", "🎉", "👀", "🚀", "⚠️", "📌", "🏆", "👏", "😀"] as const;

export const MIN_SHAPE = { w: 40, h: 28 };
export const MAX_SHAPE = 8000;
export const MAX_SHAPE_TEXT = 2000;
/** Stored images are data URLs; the server takes values up to 1 MB. */
export const MAX_IMAGE_CHARS = 950_000;
export const MAX_INK_CHARS = 60_000;
export const MAX_URL = 2000;

export const SHAPE_DEFAULT_SIZE: Record<ShapeKind, { w: number; h: number }> = {
  sticky: { w: 180, h: 180 },
  rect: { w: 200, h: 110 },
  round: { w: 200, h: 110 },
  ellipse: { w: 180, h: 120 },
  diamond: { w: 190, h: 140 },
  text: { w: 220, h: 40 },
  triangle: { w: 170, h: 140 },
  hexagon: { w: 190, h: 130 },
  star: { w: 170, h: 160 },
  parallelogram: { w: 210, h: 110 },
  bubble: { w: 210, h: 130 },
  blockArrow: { w: 210, h: 110 },
  cylinder: { w: 150, h: 160 },
  frame: { w: 800, h: 560 },
  image: { w: 320, h: 220 },
  ink: { w: 100, h: 100 },
  stamp: { w: 64, h: 64 },
  table: { w: 360, h: 120 },
  comment: { w: 40, h: 40 },
};

export const SHAPE_DEFAULT_COLOR: Record<ShapeKind, ShapeColor> = {
  sticky: "yellow", rect: "blue", round: "teal", ellipse: "purple", diamond: "orange", text: "white",
  triangle: "green", hexagon: "teal", star: "yellow", parallelogram: "pink", bubble: "white", blockArrow: "orange", cylinder: "gray",
  frame: "gray", image: "gray", ink: "white", stamp: "yellow", table: "blue", comment: "orange",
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
  /** Typed text; a frame's title; a stamp's emoji. */
  text: string;
  /** The item's colour: fill tint and default border, a pen's ink, a text box's letters. */
  color: ShapeColor;
  fontFamily: FontId | null;
  fontSize: number | null;
  /** Stacking order; higher is in front. */
  z: number;
  fill?: FillMode | null;
  /** Border colour; null follows `color`. */
  stroke?: ShapeColor | "none" | null;
  strokeStyle?: StrokeStyle | null;
  strokeWidth?: number | null;
  textColor?: ShapeColor | null;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: TextAlign | null;
  valign?: VAlign | null;
  locked?: boolean;
  /** Items with the same group id are selected and moved together. */
  groupId?: string | null;
  /** A web link opened from the item. */
  url?: string | null;
  /** Image data (a data: URL). */
  src?: string | null;
  /** A drawing: points "x,y x,y …" scaled to 0–1000 across the item's box. */
  points?: string | null;
  brush?: Brush | null;
  /** Turned clockwise around its centre, in degrees (-180..180]. */
  rotation?: number | null;
  /** A table's cells (see encodeTable). */
  cells?: string | null;
  /** A comment's messages (see encodeThread). */
  thread?: string | null;
  resolved?: boolean;
  /** The item a comment is pinned to, and where on it (from its centre, along its own sides). */
  anchorId?: string | null;
  ox?: number | null;
  oy?: number | null;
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
  route?: Route;
  width?: number;
}

export type BoardItem = BoardShape | BoardLink;

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const maybe = <T extends string>(list: readonly T[], v: unknown): T | null => (list.includes(v as T) ? (v as T) : null);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);

/** What a stored row is. Rows without a kind are mind map (tree) nodes. */
export function rowKind(r: Record<string, unknown>): "node" | "shape" | "link" {
  return r.kind === "shape" ? "shape" : r.kind === "link" ? "link" : "node";
}

export const parseFont = (v: unknown): FontId | null => (FONTS.includes(v as FontId) ? (v as FontId) : null);
export const parseFontSize = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? clampFont(v) : null);
/** Only web links are kept (no javascript: and the like). */
export const safeUrl = (v: unknown): string | null => {
  const s = str(v, MAX_URL)?.trim();
  return s && /^https?:\/\/[^\s]+$/i.test(s) ? s : null;
};
const safeImage = (v: unknown): string | null => {
  const s = str(v, MAX_IMAGE_CHARS);
  return s && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;
};

/** Reads a stored row as a shape, repairing anything out of range (it may come from another device). */
export function parseShape(r: Record<string, unknown>): BoardShape | null {
  if (rowKind(r) !== "shape" || typeof r.id !== "string") return null;
  const shape = oneOf(SHAPES, r.shape, "rect");
  const def = SHAPE_DEFAULT_SIZE[shape];
  const s: BoardShape = {
    id: r.id,
    mapId: String(r.mapId ?? ""),
    kind: "shape",
    shape,
    x: clamp(num(r.x, 0), -1e6, 1e6),
    y: clamp(num(r.y, 0), -1e6, 1e6),
    w: clamp(num(r.w, def.w), shape === "stamp" || shape === "ink" ? 8 : MIN_SHAPE.w, MAX_SHAPE),
    h: clamp(num(r.h, def.h), shape === "stamp" || shape === "ink" ? 8 : MIN_SHAPE.h, MAX_SHAPE),
    text: typeof r.text === "string" ? r.text.slice(0, MAX_SHAPE_TEXT) : "",
    color: oneOf(SHAPE_COLORS, r.color, SHAPE_DEFAULT_COLOR[shape]),
    fontFamily: parseFont(r.fontFamily),
    fontSize: parseFontSize(r.fontSize),
    z: num(r.z, 0),
    fill: maybe(FILLS, r.fill),
    stroke: r.stroke === "none" ? "none" : maybe(SHAPE_COLORS, r.stroke),
    strokeStyle: maybe(STROKE_STYLES, r.strokeStyle),
    strokeWidth: typeof r.strokeWidth === "number" && Number.isFinite(r.strokeWidth) ? clamp(Math.round(r.strokeWidth), 1, 24) : null,
    textColor: maybe(SHAPE_COLORS, r.textColor),
    bold: r.bold === true,
    italic: r.italic === true,
    underline: r.underline === true,
    strike: r.strike === true,
    align: maybe(ALIGNS, r.align),
    valign: maybe(VALIGNS, r.valign),
    locked: r.locked === true,
    groupId: str(r.groupId, 64),
    url: safeUrl(r.url),
    src: shape === "image" ? safeImage(r.src) : null,
    points: shape === "ink" ? str(r.points, MAX_INK_CHARS) : null,
    brush: shape === "ink" ? maybe(BRUSHES, r.brush) : null,
    rotation: canRotate(shape) && typeof r.rotation === "number" && Number.isFinite(r.rotation) ? normDeg(r.rotation) || null : null,
    cells: shape === "table" ? (str(r.cells, MAX_TABLE_CHARS) && parseTable(r.cells) ? (r.cells as string) : null) : null,
    ...(shape === "comment"
      ? {
          thread: str(r.thread, MAX_THREAD_CHARS),
          resolved: r.resolved === true,
          anchorId: str(r.anchorId, 64),
          ox: typeof r.ox === "number" && Number.isFinite(r.ox) ? clamp(r.ox, -MAX_SHAPE, MAX_SHAPE) : null,
          oy: typeof r.oy === "number" && Number.isFinite(r.oy) ? clamp(r.oy, -MAX_SHAPE, MAX_SHAPE) : null,
        }
      : {}),
  };
  return s;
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
    route: oneOf(ROUTES, r.route, "straight"),
    width: typeof r.width === "number" && Number.isFinite(r.width) ? clamp(Math.round(r.width), 1, 12) : 2,
  };
}

// ---------------------------------------------------------------- geometry

type Pt = { x: number; y: number };
/** Outlines of polygon shapes, in a unit box (0..1 across, 0..1 down). */
const STAR: [number, number][] = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const r = i % 2 ? 0.2 : 0.5;
  return [0.5 + r * Math.cos(a), 0.54 + r * Math.sin(a) * 1.05] as [number, number];
});
export const POLYGONS: Partial<Record<ShapeKind, [number, number][]>> = {
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]],
  triangle: [[0.5, 0], [1, 1], [0, 1]],
  hexagon: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
  star: STAR,
  parallelogram: [[0.2, 0], [1, 0], [0.8, 1], [0, 1]],
  blockArrow: [[0, 0.25], [0.62, 0.25], [0.62, 0], [1, 0.5], [0.62, 1], [0.62, 0.75], [0, 0.75]],
};

export interface Box {
  x: number; // centre
  y: number;
  w: number;
  h: number;
  /** Outline used to find where an arrow touches the item. */
  outline: "rect" | "ellipse" | "diamond" | "poly";
  /** For "poly": the outline in a unit box. */
  poly?: [number, number][];
  /** Turned clockwise by this many degrees around (x, y). */
  rot?: number | null;
}

/** An angle in degrees in (-180, 180], rounded to a tenth. */
export function normDeg(d: number): number {
  let a = ((d % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a * 10) / 10;
}
const rotate = (x: number, y: number, deg: number): Pt => {
  if (!deg) return { x, y };
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
};
/** The point in the box's own (unturned) frame. */
const toLocal = (b: { x: number; y: number; rot?: number | null }, p: Pt): Pt => {
  if (!b.rot) return p;
  const q = rotate(p.x - b.x, p.y - b.y, -b.rot);
  return { x: b.x + q.x, y: b.y + q.y };
};
const toWorld = (b: { x: number; y: number; rot?: number | null }, p: Pt): Pt => {
  if (!b.rot) return p;
  const q = rotate(p.x - b.x, p.y - b.y, b.rot);
  return { x: b.x + q.x, y: b.y + q.y };
};
/** The upright box that holds a turned one. */
export function aabb<T extends { x: number; y: number; w: number; h: number; rot?: number | null }>(r: T): T {
  if (!r.rot) return r;
  const a = (r.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return { ...r, w: r.w * c + r.h * s, h: r.w * s + r.h * c, rot: null };
}

/** The angle (degrees, clockwise from straight up) of p seen from the centre c: what a rotate handle above the item sets. */
export function handleAngle(c: Pt, p: Pt): number {
  return normDeg((Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90);
}
/** Snaps a rotation: to `step` degrees when given, otherwise only near the right angles. */
export function snapAngle(d: number, step?: number): number {
  if (step) return normDeg(Math.round(d / step) * step);
  const q = Math.round(d / 90) * 90;
  return normDeg(Math.abs(d - q) <= 4 ? q : d);
}
/** Where a point stored relative to the box's top-left ends up when the box is turned (for drawing). */
export const rotatePoint = rotate;

export const outlineOf = (shape: ShapeKind): Box["outline"] =>
  shape === "ellipse" ? "ellipse" : shape === "diamond" ? "diamond" : POLYGONS[shape] ? "poly" : "rect";

/** The outline box of a shape. */
export const shapeBox = (s: { shape: ShapeKind; x: number; y: number; w: number; h: number; rotation?: number | null }): Box => ({
  x: s.x, y: s.y, w: s.w, h: s.h, outline: outlineOf(s.shape), ...(POLYGONS[s.shape] && s.shape !== "diamond" ? { poly: POLYGONS[s.shape] } : {}),
  ...(s.rotation ? { rot: s.rotation } : {}),
});

const polyPoints = (b: Box): Pt[] => (b.poly ?? []).map(([u, v]) => ({ x: b.x - b.w / 2 + u * b.w, y: b.y - b.h / 2 + v * b.h }));

/** The point on the box's outline in the direction of `toward`, pushed out by `gap`. */
export function boundaryPoint(b: Box, toward: Pt, gap = 0): Pt {
  if (b.rot) return toWorld(b, boundaryPoint({ ...b, rot: null }, toLocal(b, toward), gap));
  const dx = toward.x - b.x;
  const dy = toward.y - b.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: b.x, y: b.y };
  const hw = b.w / 2, hh = b.h / 2;
  let t: number; // multiple of (dx, dy) that reaches the outline
  if (b.outline === "ellipse") t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  else if (b.outline === "diamond") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else if (b.outline === "poly" && b.poly?.length) {
    // the first edge the ray from the centre crosses
    const pts = polyPoints(b);
    t = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!, q = pts[(i + 1) % pts.length]!;
      const ex = q.x - p.x, ey = q.y - p.y;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const s = ((p.x - b.x) * ey - (p.y - b.y) * ex) / den; // along the ray
      const u = ((p.x - b.x) * dy - (p.y - b.y) * dx) / den; // along the edge
      if (s > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) t = Math.min(t, s);
    }
    if (!Number.isFinite(t)) t = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
  } else t = Math.min(dx === 0 ? Infinity : hw / Math.abs(dx), dy === 0 ? Infinity : hh / Math.abs(dy));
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

export interface LinkPath {
  /** SVG path data. */
  d: string;
  x1: number; y1: number; x2: number; y2: number;
  /** Unit direction the line arrives in at each end (pointing into the item), for arrow heads. */
  startDir: Pt;
  endDir: Pt;
  /** Where the label sits. */
  mid: Pt;
}

const unit = (x: number, y: number): Pt => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The line of an arrow between two items: straight, elbow (right angles) or curved. Null if they overlap. */
export function linkPath(a: Box, b: Box, route: Route = "straight", gap = 4): LinkPath | null {
  const straight = linkEnds(a, b, gap);
  if (!straight) return null;
  if (route === "straight") {
    const { x1, y1, x2, y2 } = straight;
    const d = unit(x2 - x1, y2 - y1);
    return { d: `M${r1(x1)},${r1(y1)} L${r1(x2)},${r1(y2)}`, x1, y1, x2, y2, startDir: { x: -d.x, y: -d.y }, endDir: d, mid: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } };
  }
  // leave and enter through the sides facing each other
  const A = aabb(a), B = aabb(b);
  const gapX = Math.abs(b.x - a.x) - (A.w + B.w) / 2;
  const gapY = Math.abs(b.y - a.y) - (A.h + B.h) / 2;
  const horiz = gapX >= gapY;
  const sx = horiz ? Math.sign(b.x - a.x) || 1 : 0, sy = horiz ? 0 : Math.sign(b.y - a.y) || 1;
  const far = 1e5;
  const s = boundaryPoint(a, { x: a.x + sx * far, y: a.y + sy * far }, gap);
  const e = boundaryPoint(b, { x: b.x - sx * far, y: b.y - sy * far }, gap);
  const { x: x1, y: y1 } = s, { x: x2, y: y2 } = e;
  const endDir = { x: sx, y: sy }, startDir = { x: -sx, y: -sy };
  if (route === "elbow") {
    if (horiz) {
      const mx = (x1 + x2) / 2;
      return { d: `M${r1(x1)},${r1(y1)} H${r1(mx)} V${r1(y2)} H${r1(x2)}`, x1, y1, x2, y2, startDir, endDir, mid: { x: mx, y: (y1 + y2) / 2 } };
    }
    const my = (y1 + y2) / 2;
    return { d: `M${r1(x1)},${r1(y1)} V${r1(my)} H${r1(x2)} V${r1(y2)}`, x1, y1, x2, y2, startDir, endDir, mid: { x: (x1 + x2) / 2, y: my } };
  }
  const k = Math.max(30, Math.hypot(x2 - x1, y2 - y1) * 0.45);
  const c1 = { x: x1 + sx * k, y: y1 + sy * k }, c2 = { x: x2 - sx * k, y: y2 - sy * k };
  const mid = { x: 0.125 * x1 + 0.375 * c1.x + 0.375 * c2.x + 0.125 * x2, y: 0.125 * y1 + 0.375 * c1.y + 0.375 * c2.y + 0.125 * y2 };
  return { d: `M${r1(x1)},${r1(y1)} C${r1(c1.x)},${r1(c1.y)} ${r1(c2.x)},${r1(c2.y)} ${r1(x2)},${r1(y2)}`, x1, y1, x2, y2, startDir, endDir, mid };
}

/** Triangle for an arrow head at (x2,y2) pointing away from (x1,y1). */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, size = 12): string {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const bx = x2 - ux * size, by = y2 - uy * size;
  const px = -uy * size * 0.5, py = ux * size * 0.5;
  return `${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`;
}
/** Arrow head with its tip at p, pointing along dir. */
export const arrowHeadAt = (p: Pt, dir: Pt, size = 12) => arrowHead(p.x - dir.x, p.y - dir.y, p.x, p.y, size);

function insidePoly(pts: Pt[], p: Pt): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!, b = pts[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** Distance from p to the segment ab. */
export function segDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Is the point inside the item's outline (with a little slack)? */
export function hitBox(b: Box, p: Pt, slack = 4): boolean {
  if (b.rot) return hitBox({ ...b, rot: null }, toLocal(b, p), slack);
  const dx = Math.abs(p.x - b.x), dy = Math.abs(p.y - b.y);
  const hw = b.w / 2 + slack, hh = b.h / 2 + slack;
  if (b.outline === "ellipse") return (dx * dx) / (hw * hw) + (dy * dy) / (hh * hh) <= 1;
  if (b.outline === "diamond") return dx / hw + dy / hh <= 1;
  if (b.outline === "poly" && b.poly?.length) {
    if (dx > hw || dy > hh) return false;
    const pts = polyPoints(b);
    if (insidePoly(pts, p)) return true;
    return pts.some((a, i) => segDist(p, a, pts[(i + 1) % pts.length]!) <= slack);
  }
  return dx <= hw && dy <= hh;
}

/** SVG path of a shape's outline in its own box (0..w across, 0..h down). */
export function shapePath(kind: ShapeKind, w: number, h: number): string {
  const f = (n: number) => r1(n);
  const poly = POLYGONS[kind];
  if (poly) return `M${poly.map(([u, v]) => `${f(u * w)},${f(v * h)}`).join(" L")} Z`;
  const rr = (r: number) => {
    r = Math.min(r, w / 2, h / 2);
    return `M${f(r)},0 H${f(w - r)} A${f(r)},${f(r)} 0 0 1 ${f(w)},${f(r)} V${f(h - r)} A${f(r)},${f(r)} 0 0 1 ${f(w - r)},${f(h)} H${f(r)} A${f(r)},${f(r)} 0 0 1 0,${f(h - r)} V${f(r)} A${f(r)},${f(r)} 0 0 1 ${f(r)},0 Z`;
  };
  switch (kind) {
    case "ellipse":
      return `M0,${f(h / 2)} A${f(w / 2)},${f(h / 2)} 0 1 1 ${f(w)},${f(h / 2)} A${f(w / 2)},${f(h / 2)} 0 1 1 0,${f(h / 2)} Z`;
    case "round":
      return rr(22);
    case "bubble": {
      const bh = h * 0.8, r = Math.min(18, w / 4, bh / 3);
      return `M${f(r)},0 H${f(w - r)} A${f(r)},${f(r)} 0 0 1 ${f(w)},${f(r)} V${f(bh - r)} A${f(r)},${f(r)} 0 0 1 ${f(w - r)},${f(bh)} H${f(w * 0.36)} L${f(w * 0.16)},${f(h)} L${f(w * 0.2)},${f(bh)} H${f(r)} A${f(r)},${f(r)} 0 0 1 0,${f(bh - r)} V${f(r)} A${f(r)},${f(r)} 0 0 1 ${f(r)},0 Z`;
    }
    case "cylinder": {
      const ry = Math.min(h * 0.12, 22);
      return `M0,${f(ry)} A${f(w / 2)},${f(ry)} 0 0 1 ${f(w)},${f(ry)} V${f(h - ry)} A${f(w / 2)},${f(ry)} 0 0 1 0,${f(h - ry)} Z M0,${f(ry)} A${f(w / 2)},${f(ry)} 0 0 0 ${f(w)},${f(ry)}`;
    }
    default:
      return rr(kind === "rect" ? 6 : 0);
  }
}

/** Room kept clear of the outline for the text of each shape, as fractions of the box (left, top, right, bottom). */
export const TEXT_INSET: Partial<Record<ShapeKind, [number, number, number, number]>> = {
  ellipse: [0.14, 0.14, 0.14, 0.14],
  diamond: [0.22, 0.2, 0.22, 0.2],
  triangle: [0.26, 0.42, 0.26, 0.06],
  hexagon: [0.16, 0.08, 0.16, 0.08],
  star: [0.3, 0.34, 0.3, 0.22],
  parallelogram: [0.2, 0.06, 0.2, 0.06],
  bubble: [0.05, 0.04, 0.05, 0.24],
  blockArrow: [0.04, 0.27, 0.3, 0.27],
  cylinder: [0.06, 0.24, 0.06, 0.1],
};

/** Like resizeBox for a turned item: the drag is read along the item's own sides, and the opposite corner stays put. */
export function resizeTurned(
  box: { x: number; y: number; w: number; h: number },
  rot: number | null | undefined,
  handle: "nw" | "ne" | "sw" | "se",
  dx: number,
  dy: number,
  keepAspect = false,
  min: { w: number; h: number } = MIN_SHAPE,
): { x: number; y: number; w: number; h: number } {
  if (!rot) return resizeBox(box, handle, dx, dy, keepAspect, min);
  const d = rotate(dx, dy, -rot);
  const r = resizeBox({ x: 0, y: 0, w: box.w, h: box.h }, handle, d.x, d.y, keepAspect, min);
  const o = rotate(r.x, r.y, rot);
  return { x: box.x + o.x, y: box.y + o.y, w: r.w, h: r.h };
}

/** New centre and size when a corner handle is dragged by (dx, dy) in map units. */
export function resizeBox(
  box: { x: number; y: number; w: number; h: number },
  handle: "nw" | "ne" | "sw" | "se",
  dx: number,
  dy: number,
  keepAspect = false,
  min: { w: number; h: number } = MIN_SHAPE,
): { x: number; y: number; w: number; h: number } {
  const sx = handle === "ne" || handle === "se" ? 1 : -1;
  const sy = handle === "sw" || handle === "se" ? 1 : -1;
  let w = clamp(box.w + sx * dx, min.w, MAX_SHAPE);
  let h = clamp(box.h + sy * dy, min.h, MAX_SHAPE);
  if (keepAspect && box.w > 0 && box.h > 0) {
    const s = Math.max(w / box.w, h / box.h);
    w = clamp(box.w * s, min.w, MAX_SHAPE);
    h = clamp(box.h * s, min.h, MAX_SHAPE);
  }
  // the opposite corner stays where it was
  return { x: box.x + (sx * (w - box.w)) / 2, y: box.y + (sy * (h - box.h)) / 2, w, h };
}

/** Links that touch any of the given item ids (to delete together with them). */
export function linksTouching(links: readonly BoardLink[], ids: ReadonlySet<string>): BoardLink[] {
  return links.filter((l) => ids.has(l.fromId) || ids.has(l.toId));
}

// ---------------------------------------------------------------- arranging

export interface Rect { id?: string; x: number; y: number; w: number; h: number; rot?: number | null }
export interface Guide { axis: "x" | "y"; at: number; from: number; to: number }

/**
 * Smart guides: nudges a moving box so its edges or centre line up with nearby boxes. Returns the
 * correction to add and the guide lines to draw.
 */
export function snapMove(movingIn: Rect, othersIn: readonly Rect[], threshold: number): { dx: number; dy: number; guides: Guide[] } {
  const moving = aabb(movingIn), others = othersIn.map(aabb);
  const xs = (r: Rect) => [r.x - r.w / 2, r.x, r.x + r.w / 2];
  const ys = (r: Rect) => [r.y - r.h / 2, r.y, r.y + r.h / 2];
  let best = { x: { d: Infinity, at: 0 }, y: { d: Infinity, at: 0 } };
  for (const o of others) {
    for (const a of xs(moving)) for (const b of xs(o)) if (Math.abs(b - a) < Math.abs(best.x.d) && Math.abs(b - a) <= threshold) best.x = { d: b - a, at: b };
    for (const a of ys(moving)) for (const b of ys(o)) if (Math.abs(b - a) < Math.abs(best.y.d) && Math.abs(b - a) <= threshold) best.y = { d: b - a, at: b };
  }
  const dx = Number.isFinite(best.x.d) ? best.x.d : 0;
  const dy = Number.isFinite(best.y.d) ? best.y.d : 0;
  const m = { ...moving, x: moving.x + dx, y: moving.y + dy };
  const guides: Guide[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  if (Number.isFinite(best.x.d)) {
    const at = best.x.at;
    const hits = others.filter((o) => xs(o).some((v) => near(v, at)));
    const lo = Math.min(m.y - m.h / 2, ...hits.map((o) => o.y - o.h / 2));
    const hi = Math.max(m.y + m.h / 2, ...hits.map((o) => o.y + o.h / 2));
    guides.push({ axis: "x", at, from: lo, to: hi });
  }
  if (Number.isFinite(best.y.d)) {
    const at = best.y.at;
    const hits = others.filter((o) => ys(o).some((v) => near(v, at)));
    const lo = Math.min(m.x - m.w / 2, ...hits.map((o) => o.x - o.w / 2));
    const hi = Math.max(m.x + m.w / 2, ...hits.map((o) => o.x + o.w / 2));
    guides.push({ axis: "y", at, from: lo, to: hi });
  }
  return { dx, dy, guides };
}

export const ALIGN_MODES = ["left", "hcenter", "right", "top", "vcenter", "bottom"] as const;
export type AlignMode = (typeof ALIGN_MODES)[number];

/** New centres that line the boxes up along one edge or centre line of their common bounds. */
export function alignBoxes(boxesIn: readonly (Rect & { id: string })[], mode: AlignMode): { id: string; x: number; y: number }[] {
  const boxes = boxesIn.map(aabb);
  if (boxes.length < 2) return boxes.map(({ id, x, y }) => ({ id, x, y }));
  const b = boundsOf(boxes);
  return boxes.map((r) => {
    switch (mode) {
      case "left": return { id: r.id, x: b.minX + r.w / 2, y: r.y };
      case "right": return { id: r.id, x: b.maxX - r.w / 2, y: r.y };
      case "hcenter": return { id: r.id, x: (b.minX + b.maxX) / 2, y: r.y };
      case "top": return { id: r.id, x: r.x, y: b.minY + r.h / 2 };
      case "bottom": return { id: r.id, x: r.x, y: b.maxY - r.h / 2 };
      default: return { id: r.id, x: r.x, y: (b.minY + b.maxY) / 2 };
    }
  });
}

/** Spreads the boxes so the gaps between them are equal (the outermost two stay put). */
export function distributeBoxes(boxesIn: readonly (Rect & { id: string })[], axis: "h" | "v"): { id: string; x: number; y: number }[] {
  const boxes = boxesIn.map(aabb);
  const out = boxes.map(({ id, x, y }) => ({ id, x, y }));
  if (boxes.length < 3) return out;
  const pos = (r: Rect) => (axis === "h" ? r.x : r.y);
  const size = (r: Rect) => (axis === "h" ? r.w : r.h);
  const sorted = [...boxes].sort((a, b) => pos(a) - pos(b));
  const first = sorted[0]!, last = sorted[sorted.length - 1]!;
  const span = pos(last) + size(last) / 2 - (pos(first) - size(first) / 2);
  const total = sorted.reduce((s, r) => s + size(r), 0);
  const gap = (span - total) / (sorted.length - 1);
  let edge = pos(first) - size(first) / 2;
  const at = new Map<string, number>();
  for (const r of sorted) {
    at.set(r.id, edge + size(r) / 2);
    edge += size(r) + gap;
  }
  return out.map((o) => (axis === "h" ? { ...o, x: at.get(o.id)! } : { ...o, y: at.get(o.id)! }));
}

export function boundsOf(boxes: readonly Rect[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes) {
    const r = aabb(b);
    minX = Math.min(minX, r.x - r.w / 2); maxX = Math.max(maxX, r.x + r.w / 2);
    minY = Math.min(minY, r.y - r.h / 2); maxY = Math.max(maxY, r.y + r.h / 2);
  }
  return { minX, minY, maxX, maxY };
}

/** Does the frame hold the box (its centre lies inside the frame)? */
export const insideFrame = (frame: Rect, r: Rect) => Math.abs(r.x - frame.x) <= frame.w / 2 && Math.abs(r.y - frame.y) <= frame.h / 2;

// ---------------------------------------------------------------- drawings

/** Drops points that add almost nothing to the line (Ramer–Douglas–Peucker). */
export function simplifyLine(pts: readonly Pt[], epsilon: number): Pt[] {
  if (pts.length <= 2) return [...pts];
  let idx = -1, max = 0;
  const a = pts[0]!, b = pts[pts.length - 1]!;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = segDist(pts[i]!, a, b);
    if (d > max) (max = d), (idx = i);
  }
  if (max <= epsilon) return [a, b];
  return [...simplifyLine(pts.slice(0, idx + 1), epsilon).slice(0, -1), ...simplifyLine(pts.slice(idx), epsilon)];
}

/** Turns a drawn line (map coordinates) into a stored drawing: its box and points scaled to 0–1000. */
export function encodeInk(pts: readonly Pt[], width: number): { x: number; y: number; w: number; h: number; points: string } | null {
  if (!pts.length) return null;
  const pad = width / 2 + 2;
  const b = boundsOf(pts.map((p) => ({ x: p.x, y: p.y, w: 0, h: 0 })));
  const minX = b.minX - pad, minY = b.minY - pad;
  const w = Math.max(8, b.maxX - b.minX + pad * 2), h = Math.max(8, b.maxY - b.minY + pad * 2);
  const enc = pts.map((p) => `${Math.round(((p.x - minX) / w) * 1000)},${Math.round(((p.y - minY) / h) * 1000)}`);
  const points = (enc.length === 1 ? [enc[0], enc[0]] : enc).join(" ").slice(0, MAX_INK_CHARS);
  return { x: minX + w / 2, y: minY + h / 2, w, h, points };
}

/** The points of a stored drawing in its own box (0..w, 0..h). */
export function decodeInk(points: string | null | undefined, w: number, h: number): Pt[] {
  if (!points) return [];
  const out: Pt[] = [];
  for (const pair of points.split(" ")) {
    const [a, b] = pair.split(",");
    const x = Number(a), y = Number(b);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x: (x / 1000) * w, y: (y / 1000) * h });
  }
  return out;
}

/** A smooth SVG path through the points. */
export function inkPath(pts: readonly Pt[]): string {
  if (!pts.length) return "";
  if (pts.length < 3) return `M${pts.map((p) => `${r1(p.x)},${r1(p.y)}`).join(" L")}`;
  let d = `M${r1(pts[0]!.x)},${r1(pts[0]!.y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i]!, q = pts[i + 1]!;
    d += ` Q${r1(p.x)},${r1(p.y)} ${r1((p.x + q.x) / 2)},${r1((p.y + q.y) / 2)}`;
  }
  const l = pts[pts.length - 1]!;
  return `${d} L${r1(l.x)},${r1(l.y)}`;
}

// ---------------------------------------------------------------- clipboard

const CLIP_TAG = "kairos-board-clip";

/** Board items as text for the clipboard (so they can be pasted into another board or device). */
export function encodeClip(items: readonly BoardItem[]): string {
  return JSON.stringify({ [CLIP_TAG]: 1, items });
}

/** Reads clipboard text written by encodeClip; anything else gives null. */
export function decodeClip(text: string): BoardItem[] | null {
  if (!text.includes(CLIP_TAG)) return null;
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    if (!v || v[CLIP_TAG] !== 1 || !Array.isArray(v.items)) return null;
    const out: BoardItem[] = [];
    for (const r of v.items.slice(0, 2000) as Record<string, unknown>[]) {
      const it = r && typeof r === "object" ? (rowKind(r) === "shape" ? parseShape(r) : rowKind(r) === "link" ? parseLink(r) : null) : null;
      if (it) out.push(it);
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * Copies of items for pasting: new ids, centred on `at`, arrows only between copied items, groups
 * kept together under new group ids, stacked in front from `z`.
 */
export function cloneItems(items: readonly BoardItem[], mapId: string, at: Pt, z: number, newId: () => string): BoardItem[] {
  const shapes = items.filter((i): i is BoardShape => i.kind === "shape");
  if (!shapes.length) return [];
  const b = boundsOf(shapes);
  const dx = at.x - (b.minX + b.maxX) / 2, dy = at.y - (b.minY + b.maxY) / 2;
  const ids = new Map<string, string>();
  const groups = new Map<string, string>();
  const out: BoardItem[] = [];
  for (const s of [...shapes].sort((p, q) => p.z - q.z)) {
    const id = newId();
    ids.set(s.id, id);
    const groupId = s.groupId ? (groups.get(s.groupId) ?? (groups.set(s.groupId, newId()), groups.get(s.groupId)!)) : null;
    out.push({ ...s, id, mapId, x: Math.round(s.x + dx), y: Math.round(s.y + dy), z: z++, groupId, locked: false });
  }
  for (const l of items) {
    if (l.kind === "link" && ids.has(l.fromId) && ids.has(l.toId)) out.push({ ...l, id: newId(), mapId, fromId: ids.get(l.fromId)!, toId: ids.get(l.toId)! });
  }
  return out;
}

// ---------------------------------------------------------------- tables

export const MAX_TABLE_ROWS = 40;
export const MAX_TABLE_COLS = 16;
export const MAX_CELL_TEXT = 1000;
export const MAX_TABLE_CHARS = 200_000;
export const MIN_COL = 40;

/** A table: its cells row by row, whether the first row is a header, and each column's share of the width. */
export interface Table {
  rows: string[][];
  header: boolean;
  /** Column widths as fractions adding up to 1. */
  cols: number[];
}

const evenCols = (n: number) => Array.from({ length: n }, () => 1 / n);

export function newTable(rows = 3, cols = 3, header = true): Table {
  rows = clamp(Math.round(rows), 1, MAX_TABLE_ROWS);
  cols = clamp(Math.round(cols), 1, MAX_TABLE_COLS);
  return { rows: Array.from({ length: rows }, () => Array.from({ length: cols }, () => "")), header, cols: evenCols(cols) };
}

/** Reads stored cells, repairing anything out of range. Null when it is not a table at all. */
export function parseTable(v: unknown): Table | null {
  if (typeof v !== "string" || v.length > MAX_TABLE_CHARS) return null;
  let o: unknown;
  try {
    o = JSON.parse(v);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || !Array.isArray((o as { r?: unknown }).r)) return null;
  const raw = (o as { r: unknown[] }).r.slice(0, MAX_TABLE_ROWS);
  const n = clamp(Math.max(1, ...raw.map((row) => (Array.isArray(row) ? row.length : 0))), 1, MAX_TABLE_COLS);
  if (!raw.length) return null;
  const rows = raw.map((row) => Array.from({ length: n }, (_, i) => {
    const c = Array.isArray(row) ? row[i] : "";
    return typeof c === "string" ? c.slice(0, MAX_CELL_TEXT) : "";
  }));
  const w = (o as { w?: unknown }).w;
  let cols = Array.isArray(w) && w.length === n && w.every((x) => typeof x === "number" && Number.isFinite(x) && x > 0) ? (w as number[]) : evenCols(n);
  const sum = cols.reduce((a, b) => a + b, 0);
  cols = cols.map((x) => x / sum);
  return { rows, header: (o as { h?: unknown }).h !== false, cols };
}

export function encodeTable(t: Table): string {
  const r4 = (x: number) => Math.round(x * 10000) / 10000;
  return JSON.stringify({ r: t.rows, h: t.header, w: t.cols.map(r4) });
}

export const tableOf = (s: { cells?: string | null }): Table => parseTable(s.cells) ?? newTable();

/** Sets one cell. */
export function setCell(t: Table, row: number, col: number, text: string): Table {
  if (!t.rows[row] || col < 0 || col >= t.cols.length) return t;
  return { ...t, rows: t.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? text.slice(0, MAX_CELL_TEXT) : c)) : r)) };
}

/** Adds an empty row at index `at` (default: at the end). */
export function addRow(t: Table, at = t.rows.length): Table {
  if (t.rows.length >= MAX_TABLE_ROWS) return t;
  const rows = [...t.rows];
  rows.splice(clamp(at, 0, rows.length), 0, t.cols.map(() => ""));
  return { ...t, rows };
}

/** Adds an empty column at index `at` (default: at the end); the new column takes an even share of the width. */
export function addCol(t: Table, at = t.cols.length): Table {
  if (t.cols.length >= MAX_TABLE_COLS) return t;
  const i = clamp(at, 0, t.cols.length);
  const share = 1 / (t.cols.length + 1);
  const cols = t.cols.map((c) => c * (1 - share));
  cols.splice(i, 0, share);
  return { ...t, cols, rows: t.rows.map((r) => { const n = [...r]; n.splice(i, 0, ""); return n; }) };
}

export function removeRow(t: Table, at: number): Table {
  if (t.rows.length <= 1 || !t.rows[at]) return t;
  return { ...t, rows: t.rows.filter((_, i) => i !== at) };
}

export function removeCol(t: Table, at: number): Table {
  if (t.cols.length <= 1 || at < 0 || at >= t.cols.length) return t;
  const cols = t.cols.filter((_, i) => i !== at);
  const sum = cols.reduce((a, b) => a + b, 0);
  return { ...t, cols: cols.map((c) => c / sum), rows: t.rows.map((r) => r.filter((_, i) => i !== at)) };
}

/** Moves the border after column `i` by `dx` map units in a table `width` wide (neither column gets narrower than MIN_COL). */
export function resizeCol(t: Table, i: number, dx: number, width: number): Table {
  if (i < 0 || i >= t.cols.length - 1 || width <= 0) return t;
  const a = t.cols[i]! * width, b = t.cols[i + 1]! * width;
  const d = clamp(dx, MIN_COL - a, b - MIN_COL);
  const cols = [...t.cols];
  cols[i] = (a + d) / width;
  cols[i + 1] = (b - d) / width;
  return { ...t, cols };
}

/** A table as tab-separated text (for search and for pasting elsewhere). */
export const tableText = (t: Table) => t.rows.map((r) => r.join("\t")).join("\n");

/** Tab-separated text (e.g. copied from a spreadsheet) as a table; null if it is not tabular. */
export function tableFromText(text: string): Table | null {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (lines.length < 1 || !lines.some((l) => l.includes("\t"))) return null;
  const rows = lines.slice(0, MAX_TABLE_ROWS).map((l) => l.split("\t").slice(0, MAX_TABLE_COLS).map((c) => c.trim().slice(0, MAX_CELL_TEXT)));
  const n = Math.max(...rows.map((r) => r.length));
  if (n < 2) return null;
  return { rows: rows.map((r) => Array.from({ length: n }, (_, i) => r[i] ?? "")), header: true, cols: evenCols(n) };
}

// ---------------------------------------------------------------- comments

export const MAX_COMMENT_TEXT = 2000;
export const MAX_COMMENT_MSGS = 200;
export const MAX_THREAD_CHARS = 450_000;

export interface CommentMsg {
  id: string;
  text: string;
  /** When it was written (ms). */
  at: number;
  /** When it was last changed, if it was. */
  edited?: number;
}

/** Reads a comment's stored messages, skipping anything malformed. */
export function parseThread(v: unknown): CommentMsg[] {
  if (typeof v !== "string" || v.length > MAX_THREAD_CHARS) return [];
  let o: unknown;
  try {
    o = JSON.parse(v);
  } catch {
    return [];
  }
  if (!Array.isArray(o)) return [];
  const out: CommentMsg[] = [];
  for (const m of o.slice(0, MAX_COMMENT_MSGS)) {
    if (!m || typeof m !== "object") continue;
    const { id, text, at, edited } = m as Record<string, unknown>;
    if (typeof id !== "string" || typeof text !== "string" || typeof at !== "number" || !Number.isFinite(at)) continue;
    out.push({ id: id.slice(0, 64), text: text.slice(0, MAX_COMMENT_TEXT), at, ...(typeof edited === "number" && Number.isFinite(edited) ? { edited } : {}) });
  }
  return out;
}

export const encodeThread = (msgs: readonly CommentMsg[]) => JSON.stringify(msgs.slice(0, MAX_COMMENT_MSGS));

export function addMessage(msgs: readonly CommentMsg[], id: string, text: string, at: number): CommentMsg[] {
  const t = text.trim().slice(0, MAX_COMMENT_TEXT);
  if (!t || msgs.length >= MAX_COMMENT_MSGS) return [...msgs];
  return [...msgs, { id, text: t, at }];
}

export function editMessage(msgs: readonly CommentMsg[], id: string, text: string, at: number): CommentMsg[] {
  const t = text.trim().slice(0, MAX_COMMENT_TEXT);
  return msgs.map((m) => (m.id === id && t && t !== m.text ? { ...m, text: t, edited: at } : m));
}

export const deleteMessage = (msgs: readonly CommentMsg[], id: string): CommentMsg[] => msgs.filter((m) => m.id !== id);

/**
 * Where a comment pin sits: on its item (moving and turning with it) when it has one, otherwise
 * at its own stored spot.
 */
export function commentPos(c: { x: number; y: number; ox?: number | null; oy?: number | null }, anchor?: { x: number; y: number; rotation?: number | null } | null): Pt {
  if (!anchor || c.ox == null || c.oy == null) return { x: c.x, y: c.y };
  const o = rotate(c.ox, c.oy, anchor.rotation ?? 0);
  return { x: anchor.x + o.x, y: anchor.y + o.y };
}

/** The offset to store when pinning a comment at map point p onto an item. */
export function commentOffset(p: Pt, anchor: { x: number; y: number; rotation?: number | null }): { ox: number; oy: number } {
  const o = rotate(p.x - anchor.x, p.y - anchor.y, -(anchor.rotation ?? 0));
  return { ox: Math.round(o.x * 10) / 10, oy: Math.round(o.y * 10) / 10 };
}
