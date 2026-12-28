import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  type AlignMode,
  type ArrowStyle,
  type BoardItem,
  type BoardLink,
  type BoardShape,
  type Box,
  type CommentMsg,
  type Brush,
  type FontId,
  type GeoShape,
  type Guide,
  type Layout,
  type LinkPath,
  type MindNode,
  type Placed,
  type Rect as CoreRect,
  type Route,
  type ShapeColor,
  type ShapeKind,
  type Side,
  type Table,
  ALIGNS,
  ARROWS,
  FILLS,
  FONTS,
  FONT_SIZES,
  GEO_SHAPES,
  MAX_CELL_TEXT,
  MAX_SHAPE_TEXT,
  MIND_COLORS,
  ROUTES,
  SHAPE_COLORS,
  SHAPE_DEFAULT_COLOR,
  SHAPE_DEFAULT_SIZE,
  STAMPS,
  STROKE_STYLES,
  TEXT_INSET,
  VALIGNS,
  aabb,
  addCol,
  addMessage,
  commentOffset,
  commentPos,
  deleteMessage,
  editMessage,
  encodeThread,
  parseThread,
  addRow,
  alignBoxes,
  arrowHead,
  arrowHeadAt,
  boundaryPoint,
  boundsOf,
  canReparent,
  canRotate,
  childrenMap,
  clampFont,
  cloneItems,
  decodeClip,
  decodeInk,
  distributeBoxes,
  encodeClip,
  encodeInk,
  encodeTable,
  findRoot,
  handleAngle,
  hasText,
  hitBox,
  inkPath,
  insideFrame,
  isGeo,
  keepsAspect,
  layoutMindMap,
  linkPath,
  linksTouching,
  mindMapToMarkdown,
  newTable,
  nextBranchColor,
  normDeg,
  orderBetween,
  removeCol,
  removeRow,
  resizeCol,
  resizeTurned,
  rotatePoint,
  safeUrl,
  setCell,
  segDist,
  shapeBox,
  shapePath,
  sideOf,
  simplifyLine,
  snapAngle,
  snapMove,
  subtreeIds,
  tableFromText,
  tableOf,
  tableText,
  uuidv7,
} from "@focusdeck/core";
import { Icon, type IconName } from "./Icon";
import { MAX_NODE_TEXT, type NodePatch, createItem, createNode, patchNode, setMapTitle } from "../data/mindmaps";
import { download } from "../data/export";
import { FONT_CSS, INK_DARK, LINK_DEFAULT, MIND_HEX, SHAPE_HEX, STICKY_HEX } from "./board/colors";
import { imageToDataUrl } from "./board/image";
import { BOARD_TEMPLATES, type BoardTemplate, buildTemplate } from "./board/templates";
import { type Scene, renderScenePng } from "./board/exportPng";
import { CommentThread } from "./board/CommentThread";

export { FONT_CSS, MIND_HEX, SHAPE_HEX } from "./board/colors";

type PlaceKind = Exclude<ShapeKind, "ink" | "image">;
type Tool = "select" | "hand" | "topic" | PlaceKind | "link" | "pen" | "eraser";
type Pt = { x: number; y: number };
const SHAPE_ICON: Record<GeoShape, IconName> = {
  rect: "square", round: "roundSquare", ellipse: "circle", diamond: "diamond", triangle: "triangle", hexagon: "hexagon",
  star: "star", parallelogram: "parallelogram", bubble: "bubble", blockArrow: "blockArrow", cylinder: "cylinder",
};
/** Single-key tools, as on other whiteboards (only while nothing is selected, since typing edits the selection). */
const KEY_TOOLS: Record<string, Tool> = { v: "select", h: "hand", n: "sticky", t: "text", r: "rect", o: "ellipse", l: "link", p: "pen", e: "eraser", f: "frame", b: "table", c: "comment" };
const COMMENTS_KEY = "kairos.mm.comments";
/** Items whose height grows with what is typed in them. */
const grows = (k: ShapeKind) => (hasText(k) && k !== "frame") || k === "table";
const WIDTHS = [1, 2, 4, 6, 8] as const;
const PEN_WIDTHS = [2, 4, 8, 14] as const;

interface PenSettings { brush: Brush; color: ShapeColor; width: number }
const PEN_KEY = "kairos.mm.pen";
function loadPen(): PenSettings {
  try {
    const v = JSON.parse(localStorage.getItem(PEN_KEY) ?? "null") as PenSettings | null;
    if (v && SHAPE_COLORS.includes(v.color) && (v.brush === "pen" || v.brush === "marker") && Number.isFinite(v.width)) return v;
  } catch { /* ignore */ }
  return { brush: "pen", color: "white", width: 4 };
}

/** What was copied last; also kept here so pasting works where the system clipboard cannot be read. */
let CLIP: string | null = null;

interface View { x: number; y: number; k: number }
interface Patch { id: string; fields: NodePatch }
interface Step { undo: Patch[]; redo: Patch[] }
type Drop = { kind: "child" | "before" | "after"; target: string } | { kind: "side"; side: Side; order: number } | null;
type Rect = { x: number; y: number; w: number; h: number };
type Handle = "nw" | "ne" | "sw" | "se";
type Dir = "n" | "e" | "s" | "w";
type GroupKind = "sel" | "members" | "frame" | "root" | "dup";

const MIN_K = 0.1;
const MAX_K = 4;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
const viewKey = (id: string) => `kairos.mm.view.${id}`;
const DIRS: Record<Dir, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

function edgePath(a: Placed, b: Placed): string {
  const dir = b.dir || 1;
  const x1 = a.x + dir * (a.w / 2 - (a.depth === 0 ? 6 : 0));
  const y1 = a.y;
  const x2 = b.x - dir * (b.w / 2);
  const y2 = b.y;
  const mx = x1 + (x2 - x1) * 0.5;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

const textStyle = (fontFamily: FontId | null | undefined, fontSize: number | null | undefined): CSSProperties => ({
  ...(fontFamily ? { fontFamily: FONT_CSS[fontFamily] } : {}),
  ...(fontSize ? { fontSize } : {}),
});
const dashOf = (style: string | null | undefined, w: number) => (style === "dashed" ? `${w * 4} ${w * 3}` : style === "dotted" ? `0.1 ${w * 2.4}` : undefined);
const tint = (hex: string, pct = 16) => `color-mix(in srgb, ${hex} ${pct}%, rgba(15, 23, 42, 0.9))`;

const NO_ITEMS: BoardItem[] = [];

export function MindMapEditor({ mapId, title, nodes: stored, items: storedItems = NO_ITEMS }: { mapId: string; title: string; nodes: MindNode[]; items?: BoardItem[] }) {
  const { t, i18n } = useTranslation();
  const canvasRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const nodeEls = useRef(new Map<string, HTMLDivElement>());
  const [sizes, setSizes] = useState<Map<string, { w: number; h: number }>>(new Map());
  const [view, setView] = useState<View>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(viewKey(mapId)) ?? "null") as View | null;
      if (v && [v.x, v.y, v.k].every(Number.isFinite)) return { ...v, k: clampK(v.k) };
    } catch { /* ignore */ }
    return { x: 0, y: 0, k: 1 };
  });
  const viewRef = useRef(view);
  viewRef.current = view;
  const fitted = useRef(localStorage.getItem(viewKey(mapId)) != null);
  /** Everything selected; most single-item tools work on `selected` (exactly one item). */
  const [selection, setSelection] = useState<string[]>([]);
  const selected = selection.length === 1 ? selection[0]! : null;
  const setSelected = (id: string | null) => setSelection(id ? [id] : []);
  const selSet = useMemo(() => new Set(selection), [selection]);
  /** Items being dragged together: how far they have moved so far (map units), and whether the tree goes along. */
  const [group, setGroup] = useState<{ dx: number; dy: number; tree: boolean; ids: Set<string> } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  /** What is being typed into: a node, shape or arrow label, or one cell of a table. */
  const [editing, setEditing] = useState<{ id: string; text: string; selectAll: boolean; cell?: [number, number] } | null>(null);
  /** The table cell last typed into, so the table menu knows which row and column to work on. */
  const lastCell = useRef<{ id: string; r: number; c: number } | null>(null);
  /** A table whose column is being resized (shown before it is saved). */
  const [tableLive, setTableLive] = useState<{ id: string; t: Table } | null>(null);
  const fresh = useRef<string | null>(null); // a just-created node/shape; a node is dropped again if left empty
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<GeoShape>("rect");
  const [pen, setPenState] = useState<PenSettings>(loadPen);
  const setPen = (p: Partial<PenSettings>) =>
    setPenState((cur) => {
      const next = { ...cur, ...p };
      localStorage.setItem(PEN_KEY, JSON.stringify(next));
      return next;
    });
  const [stampChar, setStampChar] = useState<string>(STAMPS[0]);
  const [stroke, setStroke] = useState<Pt[] | null>(null); // a line being drawn with the pen
  const [erased, setErased] = useState<Set<string>>(new Set()); // drawings wiped by the eraser, not yet deleted
  const [creating, setCreating] = useState<(Rect & { kind: PlaceKind }) | null>(null); // a shape being drawn by dragging
  const [guides, setGuides] = useState<Guide[]>([]);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; at: Pt; on: string | null } | null>(null);
  const [search, setSearch] = useState<{ q: string; i: number } | null>(null);
  /** The comment thread that is open, whether pins show on the board, and whether resolved ones do too. */
  const [openCmt, setOpenCmt] = useState<string | null>(null);
  const [showCmts, setShowCmts] = useState(() => localStorage.getItem(COMMENTS_KEY) !== "0");
  const [showResolved, setShowResolved] = useState(false);
  const [pinLive, setPinLive] = useState<{ id: string } & Pt | null>(null);
  const freshCmt = useRef<string | null>(null);
  const [miniOn, setMiniOn] = useState(() => localStorage.getItem("kairos.mm.minimap") === "1");
  const [gridOn, setGridOn] = useState(() => localStorage.getItem("kairos.mm.grid") !== "0");
  const [present, setPresent] = useState<number | null>(null);
  const [urlDraft, setUrlDraft] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const lastPointer = useRef<Pt | null>(null);
  const lastRoute = useRef<Route>("straight");
  const pasteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /**
   * Things created here but not yet back from the database. They are shown (and editable) at once, so
   * typing right after Tab/Enter lands in the new node instead of racing the write.
   */
  const [ghosts, setGhosts] = useState<MindNode[]>([]);
  const [ghostItems, setGhostItems] = useState<BoardItem[]>([]);
  /** Field values just written for board items, shown until the database reflects them (no flicker). */
  const [optim, setOptim] = useState<Map<string, NodePatch>>(new Map());
  const writes = useRef(new Map<string, Promise<unknown>>()); // id -> its create, awaited before patching it
  const nodes = useMemo(() => {
    const have = new Set(stored.map((n) => n.id));
    const all = ghosts.length ? [...stored, ...ghosts.filter((g) => !have.has(g.id))] : stored;
    return optim.size ? all.map((n) => (optim.has(n.id) ? ({ ...n, ...optim.get(n.id) } as MindNode) : n)) : all;
  }, [stored, ghosts, optim]);
  const items = useMemo(() => {
    const have = new Set(storedItems.map((n) => n.id));
    const all = ghostItems.length ? [...storedItems, ...ghostItems.filter((g) => !have.has(g.id))] : storedItems;
    return optim.size ? all.map((it) => (optim.has(it.id) ? ({ ...it, ...optim.get(it.id) } as BoardItem) : it)) : all;
  }, [storedItems, stored, ghostItems, optim]);
  useEffect(() => {
    if (ghosts.length && ghosts.some((g) => stored.some((n) => n.id === g.id))) setGhosts((gs) => gs.filter((g) => !stored.some((n) => n.id === g.id)));
  }, [stored, ghosts]);
  useEffect(() => {
    if (ghostItems.length && ghostItems.some((g) => storedItems.some((n) => n.id === g.id))) setGhostItems((gs) => gs.filter((g) => !storedItems.some((n) => n.id === g.id)));
    if (!optim.size) return;
    const byId = new Map<string, Record<string, unknown>>([
      ...storedItems.map((i) => [i.id, i as unknown as Record<string, unknown>] as const),
      ...stored.map((n) => [n.id, n as unknown as Record<string, unknown>] as const),
    ]);
    const done = [...optim].filter(([id, p]) => {
      const r = byId.get(id);
      return !r || Object.entries(p).every(([k, v]) => JSON.stringify(r[k] ?? null) === JSON.stringify(v ?? null));
    });
    if (done.length) setOptim((m) => {
      const next = new Map(m);
      for (const [id] of done) next.delete(id);
      return next;
    });
  }, [storedItems, ghostItems, optim]);

  const history = useRef<{ past: Step[]; future: Step[] }>({ past: [], future: [] });
  const [, bump] = useState(0);
  const [menu, setMenu] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; drop: Drop } | null>(null);
  const [live, setLive] = useState<({ id: string; rot?: number } & Rect) | null>(null); // a shape being moved, resized or turned
  const [linkDraft, setLinkDraft] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const treeShift = group?.tree ? group : null;
  const layout: Layout = useMemo(
    () => layoutMindMap(nodes, sizes, undefined, treeShift ? { dx: treeShift.dx, dy: treeShift.dy } : undefined),
    [nodes, sizes, treeShift?.dx, treeShift?.dy], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const kids = useMemo(() => childrenMap(nodes), [nodes]);
  const parentOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const [p, list] of kids) for (const c of list) m.set(c.id, p);
    return m;
  }, [kids]);
  const root = layout.rootId ? byId.get(layout.rootId) ?? null : null;
  const shapes = useMemo(
    () => items.filter((i): i is BoardShape => i.kind === "shape" && i.shape !== "comment" && !erased.has(i.id)).sort((a, b) => a.z - b.z),
    [items, erased],
  );
  /** Comment threads pinned on the board (not shapes: they are not selected, moved, exported or snapped to). */
  const comments = useMemo(() => items.filter((i): i is BoardShape => i.kind === "shape" && i.shape === "comment").sort((a, b) => a.z - b.z), [items]);
  const frames = useMemo(() => shapes.filter((s) => s.shape === "frame"), [shapes]);
  /** Frames in reading order (rows top to bottom, left to right in a row): the order of the frame list and presentations. */
  const frameList = useMemo(() => {
    const top = (f: BoardShape) => f.y - f.h / 2;
    const list = [...frames].sort((a, b) => top(a) - top(b));
    const rows: BoardShape[][] = [];
    for (const f of list) {
      const row = rows[rows.length - 1];
      if (row && top(f) < top(row[0]!) + Math.min(row[0]!.h, f.h) / 2) row.push(f);
      else rows.push([f]);
    }
    return rows.flatMap((r) => r.sort((a, b) => a.x - a.w / 2 - (b.x - b.w / 2)));
  }, [frames]);
  const links = useMemo(() => items.filter((i): i is BoardLink => i.kind === "link"), [items]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const exists = (id: string) => byId.has(id) || itemById.has(id);
  const shapeOf = (id: string) => {
    const s = itemById.get(id);
    return s?.kind === "shape" ? s : undefined;
  };
  const isLocked = (id: string) => !!shapeOf(id)?.locked;

  // ---------- persistence of the view, and the map title following the root text ----------
  useEffect(() => {
    if (!fitted.current || present != null) return;
    const h = setTimeout(() => localStorage.setItem(viewKey(mapId), JSON.stringify(view)), 300);
    return () => clearTimeout(h);
  }, [view, mapId, present]);
  useEffect(() => {
    if (root && root.text.trim() && root.text.trim() !== title) void setMapTitle(mapId, root.text);
  }, [root, title, mapId]);
  useEffect(() => {
    if (!toast) return;
    const h = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(h);
  }, [toast]);

  // main branches without a stored side/colour (older maps) are pinned as they are now, once measured
  const pinned = useRef(false);
  useEffect(() => {
    if (pinned.current || !layout.rootId || nodes.some((n) => !layout.hidden.has(n.id) && !sizes.has(n.id))) return;
    pinned.current = true;
    for (const c of kids.get(layout.rootId) ?? []) {
      const s = sideOf(layout, c.id);
      const color = layout.placed.get(c.id)?.color;
      const patch: NodePatch = {};
      if (c.side == null && s) patch.side = s;
      if (c.color == null && color) patch.color = color;
      if (Object.keys(patch).length) void patchNode(c.id, patch);
    }
  }, [layout, nodes, sizes, kids]);

  // ---------- measuring nodes and shapes (node sizes drive the layout; shape heights grow with text) ----------
  const measure = useCallback(() => {
    let changed = false;
    const next = new Map(sizes);
    for (const [id, el] of nodeEls.current) {
      const w = el.offsetWidth, h = el.offsetHeight;
      const cur = next.get(id);
      if (!cur || cur.w !== w || cur.h !== h) {
        next.set(id, { w, h });
        changed = true;
      }
    }
    if (changed) setSizes(next);
  }, [sizes]);
  useLayoutEffect(measure);

  /** Where a shape is drawn (live while dragging) and its outline box (taller if its text overflows). */
  const shapeRect = (s: BoardShape): Rect =>
    live?.id === s.id ? live : group?.ids.has(s.id) ? { x: s.x + group.dx, y: s.y + group.dy, w: s.w, h: s.h } : s;
  const rotOf = (s: BoardShape) => (live?.id === s.id && live.rot != null ? live.rot : s.rotation ?? 0);
  const boxOf = (id: string): Box | null => {
    const s = itemById.get(id);
    if (s?.kind === "shape") {
      const r = shapeRect(s);
      const h = grows(s.shape) ? Math.max(r.h, sizes.get(id)?.h ?? 0) : r.h;
      // a taller item grows downwards along its own sides; it turns around its stored centre
      const rot = rotOf(s);
      const off = rotatePoint(0, (h - r.h) / 2, rot);
      return shapeBox({ shape: s.shape, x: r.x + off.x, y: r.y + off.y, w: r.w, h, rotation: rot });
    }
    const p = layout.placed.get(id);
    return p && sizes.has(id) ? { x: p.x, y: p.y, w: p.w, h: p.h, outline: "rect" } : null;
  };

  // ---------- view helpers ----------
  const contentBounds = () => {
    const b = layout.rootId ? { ...layout.bounds } : { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const s0 of shapes) {
      const bx = boxOf(s0.id);
      const s = bx ? aabb(bx) : s0; // turned and grown items take up more room
      b.minX = Math.min(b.minX, s.x - s.w / 2);
      b.maxX = Math.max(b.maxX, s.x + s.w / 2);
      b.minY = Math.min(b.minY, s.y - s.h / 2 - (s0.shape === "frame" ? 30 : 0));
      b.maxY = Math.max(b.maxY, s.y + s.h / 2);
    }
    return b;
  };
  const zoomToBounds = (b: { minX: number; minY: number; maxX: number; maxY: number }, bare = false, maxK = 1.25) => {
    const el = canvasRef.current;
    if (!el || !Number.isFinite(b.minX)) return;
    const left = bare ? 0 : 64, top = bare ? 0 : 56; // room for the tool bar on the left and the header on top
    const pad = bare ? 24 : 28; // screen pixels around the content
    const w = el.clientWidth - left, h = el.clientHeight - top;
    const k = clampK(Math.min((w - pad * 2) / Math.max(1, b.maxX - b.minX), (h - pad * 2) / Math.max(1, b.maxY - b.minY), maxK));
    setView({ k, x: left + w / 2 - k * ((b.minX + b.maxX) / 2), y: top + h / 2 - k * ((b.minY + b.maxY) / 2) });
  };
  const fit = () => {
    const el = canvasRef.current;
    if (!el) return;
    if (!layout.rootId && !shapes.length) {
      // an empty board: put the origin in the middle at 100%
      setView({ k: 1, x: 64 + (el.clientWidth - 64) / 2, y: 56 + (el.clientHeight - 56) / 2 });
      return;
    }
    zoomToBounds(contentBounds());
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useLayoutEffect(() => {
    if (fitted.current || nodes.some((n) => !layout.hidden.has(n.id) && !sizes.has(n.id)) || shapes.some((x) => !sizes.has(x.id))) return;
    fitted.current = true;
    fitRef.current();
  }, [layout, nodes, sizes, shapes]);
  const frameBounds = (f: Rect) => ({ minX: f.x - f.w / 2, minY: f.y - f.h / 2, maxX: f.x + f.w / 2, maxY: f.y + f.h / 2 });

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const v = viewRef.current;
    const cx = px ?? el.clientWidth / 2, cy = py ?? el.clientHeight / 2;
    const k = clampK(v.k * factor);
    setView({ k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k });
  }, []);
  /** Brings an item to the middle of the screen (zooming in if it would be too small to read). */
  // ---------- comments ----------
  /** Where a comment pin is drawn: on its item when it has one. */
  const pinAt = (c: BoardShape): Pt => {
    if (pinLive?.id === c.id) return pinLive;
    const a = c.anchorId ? shapeOf(c.anchorId) : undefined;
    if (a) {
      const r = shapeRect(a);
      return commentPos(c, { x: r.x, y: r.y, rotation: rotOf(a) });
    }
    const n = c.anchorId ? layout.placed.get(c.anchorId) : undefined;
    return commentPos(c, n ? { x: n.x, y: n.y } : null);
  };
  /** Pins a comment at p, onto the item there if there is one. */
  const pinFields = (p: Pt): NodePatch => {
    const on = itemAt(p);
    const a = on ? shapeOf(on) : undefined;
    const n = on && !a ? layout.placed.get(on) : undefined;
    const anchor = a ? { x: a.x, y: a.y, rotation: a.rotation } : n ? { x: n.x, y: n.y } : null;
    return { x: Math.round(p.x), y: Math.round(p.y), anchorId: anchor ? on : null, ...(anchor ? commentOffset(p, anchor) : { ox: null, oy: null }) };
  };
  const addComment = (p: Pt) => {
    const c = makeShape("comment", p, { thread: "[]", resolved: false, ...pinFields(p) });
    spawnItem(c, false, false);
    freshCmt.current = c.id;
    setSelection([]);
    setOpenCmt(c.id);
  };
  /** Closes the open thread; a new comment left without a message is dropped again. */
  const closeComment = () => {
    const id = openCmt;
    setOpenCmt(null);
    if (!id || freshCmt.current !== id) return;
    freshCmt.current = null;
    const c = itemById.get(id);
    if (c?.kind === "shape" && parseThread(c.thread).length) return;
    const last = history.current.past[history.current.past.length - 1];
    if (last?.redo[0]?.id === id) history.current.past.pop();
    bump((x) => x + 1);
    setGhostItems((gs) => gs.filter((g) => g.id !== id));
    void settled(id).then(() => patchNode(id, { deletedAt: Date.now() }));
  };
  const setThread = (c: BoardShape, msgs: CommentMsg[]) => {
    if (freshCmt.current === c.id && msgs.length) {
      // the first message is part of making the comment: one undo removes both
      freshCmt.current = null;
      const thread = encodeThread(msgs);
      setGhostItems((gs) => gs.map((g) => (g.id === c.id ? { ...g, thread } : g)));
      setOptim((m) => new Map(m).set(c.id, { ...m.get(c.id), thread }));
      void settled(c.id).then(() => patchNode(c.id, { thread }));
      return;
    }
    void change(c.id, { thread: encodeThread(msgs) });
  };
  const openThread = (id: string) => {
    const c = itemById.get(id);
    if (c?.kind !== "shape") return;
    const p = pinAt(c);
    const el = canvasRef.current;
    if (el) {
      const k = Math.max(viewRef.current.k, 0.8);
      setView({ k, x: el.clientWidth / 2 - 170 - k * p.x, y: el.clientHeight / 2 - k * p.y });
    }
    if (c.resolved) setShowResolved(true);
    setMenu(null);
    setOpenCmt(id);
  };
  const toggleShowCmts = () =>
    setShowCmts((v) => {
      localStorage.setItem(COMMENTS_KEY, v ? "0" : "1");
      if (v) setOpenCmt(null);
      return !v;
    });

  const centerOn = (id: string) => {
    const el = canvasRef.current;
    const b = boxOf(id);
    if (!el || !b) return;
    const v = viewRef.current;
    const k = v.k < 0.6 ? 0.9 : v.k;
    setView({ k, x: el.clientWidth / 2 - k * b.x, y: el.clientHeight / 2 - k * b.y });
  };

  /** Keep the selected node on screen (e.g. a new child created at the edge). */
  useEffect(() => {
    const el = canvasRef.current;
    const p = selected ? layout.placed.get(selected) : null;
    if (!el || !p || !sizes.has(p.id)) return;
    const v = viewRef.current;
    const m = 40;
    const left = v.x + (p.x - p.w / 2) * v.k, right = v.x + (p.x + p.w / 2) * v.k;
    const top = v.y + (p.y - p.h / 2) * v.k, bottom = v.y + (p.y + p.h / 2) * v.k;
    let dx = 0, dy = 0;
    if (left < m + 56) dx = m + 56 - left; else if (right > el.clientWidth - m) dx = el.clientWidth - m - right;
    if (top < m + 56) dy = m + 56 - top; else if (bottom > el.clientHeight - m - 70) dy = el.clientHeight - m - 70 - bottom;
    if (dx || dy) setView({ ...v, x: v.x + dx, y: v.y + dy });
  }, [selected, layout, sizes]);

  // ---------- history ----------
  /** Starts a mind map tree on a board that has none: a centre topic at the given point. */
  const addTopic = (at: Pt) => {
    if (layout.rootId) return;
    const id = uuidv7();
    const x = Math.round(at.x), y = Math.round(at.y);
    setGhosts((gs) => [...gs, { id, mapId, parentId: null, text: "", color: null, side: null, order: 1, collapsed: false, x, y }]);
    const write = createNode(mapId, null, 1, "", null, null, id).then(() => patchNode(id, { x, y }));
    writes.current.set(id, write);
    void write.finally(() => writes.current.delete(id));
    record({ undo: [{ id, fields: { deletedAt: Date.now() } }], redo: [{ id, fields: { deletedAt: null } }] });
    fresh.current = id;
    setMenu(null);
    setSelected(id);
    setEditing({ id, text: "", selectAll: false });
  };
  const viewCentre = () => {
    const el = canvasRef.current;
    return el ? toMap(el.clientWidth / 2, el.clientHeight / 2) : { x: 0, y: 0 };
  };

  const settled = async (id: string) => {
    await writes.current.get(id)?.catch(() => undefined);
  };
  const apply = async (patches: Patch[]) => {
    for (const p of patches) {
      await settled(p.id);
      await patchNode(p.id, p.fields);
    }
  };
  const record = (step: Step) => {
    history.current.past.push(step);
    if (history.current.past.length > 200) history.current.past.shift();
    history.current.future = [];
    bump((x) => x + 1);
  };
  /** Shows board item changes at once; the database catches up behind. */
  const showNow = (patches: Patch[]) => {
    const forItems = patches
      .filter((p) => (itemById.has(p.id) || byId.has(p.id)) && !("deletedAt" in p.fields));
    if (!forItems.length) return;
    setOptim((m) => {
      const next = new Map(m);
      for (const p of forItems) next.set(p.id, { ...next.get(p.id), ...p.fields });
      return next;
    });
  };
  const run = async (step: Step) => {
    record(step);
    showNow(step.redo);
    await apply(step.redo);
  };
  const undo = async () => {
    const s = history.current.past.pop();
    if (!s) return;
    history.current.future.push(s);
    bump((x) => x + 1);
    showNow(s.undo);
    await apply(s.undo);
  };
  const redo = async () => {
    const s = history.current.future.pop();
    if (!s) return;
    history.current.past.push(s);
    bump((x) => x + 1);
    showNow(s.redo);
    await apply(s.redo);
  };
  const rowOf = (id: string) => (byId.get(id) ?? itemById.get(id)) as unknown as Record<string, unknown> | undefined;
  /** Changes fields of any node/shape/arrow as one undoable step. */
  const change = async (id: string, fields: NodePatch) => {
    const r = rowOf(id);
    if (!r) return;
    const changed = Object.entries(fields).filter(([k, v]) => JSON.stringify(r[k] ?? null) !== JSON.stringify(v ?? null));
    if (!changed.length) return;
    const after = Object.fromEntries(changed);
    const prior = Object.fromEntries(changed.map(([k]) => [k, r[k] ?? null]));
    await run({ undo: [{ id, fields: prior }], redo: [{ id, fields: after }] });
  };

  /** The same change to several things as one undoable step (fields that do not apply are skipped by the caller). */
  const changeMany = async (ids: string[], fields: NodePatch | ((r: Record<string, unknown>) => NodePatch | null)) => {
    const undo: Patch[] = [], redo: Patch[] = [];
    for (const id of ids) {
      const r = rowOf(id);
      if (!r) continue;
      const f = typeof fields === "function" ? fields(r) : fields;
      if (!f) continue;
      const changed = Object.entries(f).filter(([k, v]) => JSON.stringify(r[k] ?? null) !== JSON.stringify(v ?? null));
      if (!changed.length) continue;
      redo.push({ id, fields: Object.fromEntries(changed) });
      undo.push({ id, fields: Object.fromEntries(changed.map(([k]) => [k, r[k] ?? null])) });
    }
    if (redo.length) await run({ undo, redo });
  };

  // ---------- actions ----------
  const textOf = (id: string) => (byId.get(id)?.text ?? (itemById.get(id) as { text?: string } | undefined)?.text ?? "");
  const canEdit = (id: string) => {
    const s = shapeOf(id);
    return exists(id) && (!s || ((hasText(s.shape) || s.shape === "table") && !s.locked));
  };
  const startCell = (id: string, row: number, col: number, text?: string) => {
    const s = shapeOf(id);
    if (!s || s.locked || s.shape !== "table") return;
    const tb = tableLive?.id === id ? tableLive.t : tableOf(s);
    if (!tb.rows[row] || col < 0 || col >= tb.cols.length) return;
    lastCell.current = { id, r: row, c: col };
    setMenu(null);
    setSelected(id);
    setEditing({ id, text: text ?? tb.rows[row]![col]!, selectAll: text == null, cell: [row, col] });
  };
  const startEdit = (id: string, text?: string) => {
    if (shapeOf(id)?.shape === "table") {
      const c = lastCell.current?.id === id ? lastCell.current : { r: 0, c: 0 };
      return startCell(id, c.r, c.c, text);
    }
    if (!canEdit(id)) return;
    setMenu(null);
    setSelected(id);
    setEditing({ id, text: text ?? textOf(id), selectAll: text == null });
  };

  /** Creates a node optimistically and opens it for typing straight away. */
  const spawn = (parentId: string, order: number, side: Side | null, extra: Step = { undo: [], redo: [] }) => {
    const id = uuidv7();
    // main branches get their own colour, stored so it stays put when branches are reordered
    const color = parentId === layout.rootId ? nextBranchColor((kids.get(parentId) ?? []).map((c) => layout.placed.get(c.id)?.color ?? c.color)) : null;
    setGhosts((gs) => [...gs, { id, mapId, parentId, text: "", color, side, order, collapsed: false }]);
    const write = createNode(mapId, parentId, order, "", side, color, id);
    writes.current.set(id, write);
    void write.finally(() => writes.current.delete(id));
    record({ undo: [{ id, fields: { deletedAt: Date.now() } }, ...extra.undo], redo: [{ id, fields: { deletedAt: null } }, ...extra.redo] });
    fresh.current = id;
    setMenu(null);
    setSelected(id);
    setEditing({ id, text: "", selectAll: false });
  };

  /** Adds board items optimistically as one undoable step; returns the new shape ids. */
  const spawnMany = (made: BoardItem[], select = true): string[] => {
    if (!made.length) return [];
    setGhostItems((gs) => [...gs, ...made]);
    for (const it of made) {
      const w = createItem(it);
      writes.current.set(it.id, w);
      void w.finally(() => writes.current.delete(it.id));
    }
    const now = Date.now();
    record({ undo: made.map((it) => ({ id: it.id, fields: { deletedAt: now } })), redo: made.map((it) => ({ id: it.id, fields: { deletedAt: null } })) });
    setMenu(null);
    const ids = made.filter((it) => it.kind === "shape").map((it) => it.id);
    if (select) setSelection(ids);
    return ids;
  };
  /** Adds one item; shapes with text open for typing. */
  const spawnItem = (item: BoardItem, edit: boolean, select = true) => {
    spawnMany([item], false);
    if (select || edit) setSelected(item.id);
    if (edit) {
      fresh.current = item.id;
      setEditing({ id: item.id, text: "", selectAll: false });
    }
  };
  const topZ = () => shapes.reduce((m, s) => Math.max(m, s.z), 0) + 1;
  const bottomZ = () => shapes.reduce((m, s) => Math.min(m, s.z), 0) - 1;

  const makeShape = (kind: ShapeKind, at: Pt, extra: Partial<BoardShape> = {}): BoardShape => ({
    id: uuidv7(), mapId, kind: "shape", shape: kind, x: Math.round(at.x), y: Math.round(at.y), ...SHAPE_DEFAULT_SIZE[kind],
    text: "", color: SHAPE_DEFAULT_COLOR[kind], fontFamily: kind === "sticky" ? "hand" : null, fontSize: null, z: topZ(), ...extra,
  });

  const addShape = (kind: PlaceKind, at: Pt, size?: { w: number; h: number }) => {
    const extra: Partial<BoardShape> = size ? { w: Math.round(size.w), h: Math.round(size.h) } : {};
    if (kind === "frame") extra.text = t("mm.frameTitle", { n: frames.length + 1 });
    if (kind === "stamp") extra.text = stampChar;
    if (kind === "table") {
      const cols = size ? Math.max(1, Math.min(8, Math.round(size.w / 120))) : 3;
      const rows = size ? Math.max(2, Math.min(20, Math.round(size.h / 40))) : 3;
      extra.cells = encodeTable(newTable(rows, cols));
      const item = makeShape(kind, at, extra);
      spawnItem(item, false);
      lastCell.current = { id: item.id, r: 0, c: 0 };
      setEditing({ id: item.id, text: "", selectAll: false, cell: [0, 0] });
      return;
    }
    spawnItem(makeShape(kind, at, extra), hasText(kind) && kind !== "frame");
  };

  const newLink = (fromId: string, toId: string, extra: Partial<BoardLink> = {}): BoardLink => ({
    id: uuidv7(), mapId, kind: "link", fromId, toId, text: "", color: null, arrow: "end", dashed: false, route: lastRoute.current, width: 2, ...extra,
  });
  const addLink = (fromId: string, toId: string) => {
    if (fromId === toId || !exists(fromId) || !exists(toId)) return;
    if (links.some((l) => (l.fromId === fromId && l.toId === toId) || (l.fromId === toId && l.toId === fromId))) return; // already connected
    spawnItem(newLink(fromId, toId), false);
  };

  /** A copy of an item's look (not its text) for a new item made next to it. */
  const styleOf = (s: BoardShape | undefined): Partial<BoardShape> =>
    s ? {
      color: s.color, fill: s.fill, stroke: s.stroke, strokeStyle: s.strokeStyle, strokeWidth: s.strokeWidth, textColor: s.textColor,
      fontFamily: s.fontFamily, fontSize: s.fontSize, bold: s.bold, italic: s.italic, underline: s.underline, strike: s.strike, align: s.align, valign: s.valign,
    } : {};
  /** A new item connected to `fromId`: placed at `at`, or next to it in direction `dir`, then opened for typing. */
  const growFrom = (fromId: string, opt: { dir?: Dir; at?: Pt }) => {
    const b = boxOf(fromId);
    if (!b) return;
    const src = shapeOf(fromId);
    const same = src && hasText(src.shape) && src.shape !== "frame" && src.shape !== "text";
    const kind: ShapeKind = same ? src.shape : "rect";
    const size = same ? { w: src.w, h: src.h } : SHAPE_DEFAULT_SIZE[kind];
    let at = opt.at;
    if (!at) {
      const [ux, uy] = DIRS[opt.dir ?? "e"];
      at = { x: b.x + ux * (b.w / 2 + 80 + size.w / 2), y: b.y + uy * (b.h / 2 + 80 + size.h / 2) };
      // the spot is taken: step sideways until it is free
      for (let i = 0; i < 8 && itemAt(at); i++) at = { x: at.x + (uy ? size.w + 40 : 0), y: at.y + (ux ? size.h + 40 : 0) };
    }
    const s = makeShape(kind, at, { ...(same ? styleOf(src) : {}), ...size });
    spawnMany([s, newLink(fromId, s.id)], false);
    fresh.current = s.id;
    setSelected(s.id);
    setEditing({ id: s.id, text: "", selectAll: false });
  };

  const addChild = async (parentId: string) => {
    const parent = byId.get(parentId);
    if (!parent) return;
    const list = kids.get(parentId) ?? [];
    // a new main branch is pinned to the lighter side, so later growth never flips branches around
    let side: Side | null = null;
    if (parentId === layout.rootId) {
      const load = { left: 0, right: 0 };
      for (const c of list) {
        const s = sideOf(layout, c.id) ?? c.side;
        if (s) load[s] += subtreeIds(nodes, c.id).filter((x) => !layout.hidden.has(x)).length;
      }
      side = load.right <= load.left ? "right" : "left";
    }
    const extra: Step = { undo: [], redo: [] };
    if (parent.collapsed) {
      extra.undo.push({ id: parentId, fields: { collapsed: true } });
      extra.redo.push({ id: parentId, fields: { collapsed: false } });
      void settled(parentId).then(() => patchNode(parentId, { collapsed: false }));
    }
    spawn(parentId, orderBetween(list[list.length - 1]?.order, undefined), side, extra);
  };

  const addSibling = async (id: string) => {
    const pid = parentOf.get(id);
    if (!pid) return addChild(id); // the root has no siblings: add a branch
    const list = kids.get(pid) ?? [];
    const i = list.findIndex((x) => x.id === id);
    const side = pid === layout.rootId ? (sideOf(layout, id) ?? byId.get(id)?.side ?? null) : null;
    spawn(pid, orderBetween(list[i]?.order, list[i + 1]?.order), side);
  };

  /** Deletes nodes (with their branches), shapes and arrows; arrows attached to deleted things go too. Locked items stay. */
  const removeMany = async (targets: string[]) => {
    // the centre alone is only deleted once its branches are gone (Select all + Delete clears everything)
    const list = targets.filter((id) => exists(id) && !isLocked(id) && !(targets.length === 1 && id === layout.rootId && hasKids(id)));
    if (!list.length) return;
    let next: string | null = null;
    if (list.length === 1 && byId.has(list[0]!)) {
      const id = list[0]!;
      const pid = parentOf.get(id) ?? null;
      const sibs = pid ? (kids.get(pid) ?? []) : [];
      const i = sibs.findIndex((x) => x.id === id);
      next = sibs[i + 1]?.id ?? sibs[i - 1]?.id ?? pid;
    }
    const gone = new Set<string>();
    for (const id of list) for (const x of byId.has(id) ? subtreeIds(nodes, id) : [id]) gone.add(x);
    for (const l of linksTouching(links, gone)) gone.add(l.id);
    const now = Date.now();
    const all = [...gone];
    // comments on deleted items stay where they are
    const unpin = comments.filter((c) => c.anchorId && gone.has(c.anchorId)).map((c) => {
      const p = pinAt(c);
      return { id: c.id, undo: { x: c.x, y: c.y, anchorId: c.anchorId, ox: c.ox ?? null, oy: c.oy ?? null }, redo: { x: Math.round(p.x), y: Math.round(p.y), anchorId: null, ox: null, oy: null } };
    });
    setGhostItems((gs) => gs.filter((g) => !gone.has(g.id)));
    await run({
      undo: [...all.map((x) => ({ id: x, fields: { deletedAt: null } as NodePatch })), ...unpin.map((u) => ({ id: u.id, fields: u.undo }))],
      redo: [...all.map((x) => ({ id: x, fields: { deletedAt: now } as NodePatch })), ...unpin.map((u) => ({ id: u.id, fields: u.redo }))],
    });
    setSelected(next);
  };
  const remove = (id: string) => removeMany([id]);

  /** The shapes (and arrows between them) among `ids`, as they are now. */
  const clipOf = (ids: string[]): BoardItem[] => {
    const set = new Set(ids.filter((id) => shapeOf(id)));
    return [...shapes.filter((s) => set.has(s.id)), ...links.filter((l) => set.has(l.fromId) && set.has(l.toId))];
  };
  /** Copies of the selected shapes (and arrows between them), moved by (dx, dy); returns the copies' ids. */
  const duplicateMany = (ids: string[], dx = 32, dy = 32, select = true): string[] => {
    const clip = clipOf(ids);
    const sh = clip.filter((i): i is BoardShape => i.kind === "shape");
    if (!sh.length) return [];
    const b = boundsOf(sh);
    return spawnMany(cloneItems(clip, mapId, { x: (b.minX + b.maxX) / 2 + dx, y: (b.minY + b.maxY) / 2 + dy }, topZ(), uuidv7), select);
  };

  // ---------- clipboard ----------
  const pasteAt = () => lastPointer.current ?? viewCentre();
  const copySel = (cut = false) => {
    const clip = clipOf(selection);
    const texts = selection.filter((id) => byId.has(id)).map((id) => byId.get(id)!.text).filter(Boolean);
    if (!clip.length && !texts.length) return false;
    const text = clip.length ? encodeClip(clip) : texts.join("\n");
    CLIP = text;
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setToast(t(cut ? "mm.cutItems" : "mm.copiedItems", { count: clip.filter((i) => i.kind === "shape").length || texts.length }));
    if (cut) void removeMany(clip.filter((i) => i.kind === "shape").map((i) => i.id));
    return true;
  };
  /** Pastes board items copied here or on another board; plain text becomes a sticky note. */
  const pasteText = (text: string, at: Pt): boolean => {
    const clip = decodeClip(text);
    if (clip?.length) return spawnMany(cloneItems(clip, mapId, at, topZ(), uuidv7)).length > 0;
    const plain = text.trim();
    if (!plain) return false;
    const tb = tableFromText(text);
    if (tb) {
      spawnMany([makeShape("table", at, { cells: encodeTable(tb), w: Math.min(1400, tb.cols.length * 150), h: tb.rows.length * 40 })]);
      return true;
    }
    spawnMany([makeShape("sticky", at, { text: plain.slice(0, MAX_SHAPE_TEXT) })]);
    return true;
  };
  const addImages = async (files: File[], at: Pt) => {
    const made: BoardShape[] = [];
    let z = topZ();
    for (const [i, f] of files.slice(0, 12).entries()) {
      const img = await imageToDataUrl(f);
      if (!img) {
        setToast(t("mm.imageFailed"));
        continue;
      }
      const s = Math.min(1, 420 / Math.max(img.w, img.h));
      made.push(makeShape("image", { x: at.x + i * 36, y: at.y + i * 36 }, { w: Math.max(40, Math.round(img.w * s)), h: Math.max(28, Math.round(img.h * s)), src: img.src, z: z++ }));
    }
    spawnMany(made);
  };
  const pasteRef = useRef<(e: ClipboardEvent) => void>(() => undefined);
  pasteRef.current = (e: ClipboardEvent) => {
    if (document.activeElement !== canvasRef.current || editing) return;
    clearTimeout(pasteTimer.current);
    e.preventDefault();
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (files.length) return void addImages(files, pasteAt());
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (!pasteText(text, pasteAt()) && CLIP) pasteText(CLIP, pasteAt());
  };
  useEffect(() => {
    const h = (e: ClipboardEvent) => pasteRef.current(e);
    document.addEventListener("paste", h);
    return () => document.removeEventListener("paste", h);
  }, []);
  /** ⌘V: the paste event normally brings the clipboard; where it does not come, paste what was copied here. */
  const schedulePaste = () => {
    clearTimeout(pasteTimer.current);
    const at = pasteAt();
    pasteTimer.current = setTimeout(() => {
      if (CLIP) pasteText(CLIP, at);
      else void navigator.clipboard?.readText?.().then((tx) => tx && pasteText(tx, at)).catch(() => undefined);
    }, 80);
  };

  /** Moves the selected shapes, and the whole tree if any of its nodes is selected, by (dx, dy). */
  const moveGroup = async (ids: string[], dx: number, dy: number) => {
    if (!dx && !dy) return;
    const undo: Patch[] = [], redo: Patch[] = [];
    let tree = false;
    for (const id of ids) {
      const s = itemById.get(id);
      if (s?.kind === "shape") {
        if (s.locked) continue;
        undo.push({ id, fields: { x: s.x, y: s.y } });
        redo.push({ id, fields: { x: Math.round(s.x + dx), y: Math.round(s.y + dy) } });
      } else if (byId.has(id)) tree = true;
    }
    if (tree && root) {
      const rx = root.x ?? 0, ry = root.y ?? 0;
      undo.push({ id: root.id, fields: { x: root.x ?? null, y: root.y ?? null } });
      redo.push({ id: root.id, fields: { x: Math.round(rx + dx), y: Math.round(ry + dy) } });
    }
    if (redo.length) await run({ undo, redo });
  };

  /** All shapes in the same group as the item (or just the item). */
  const membersOf = (id: string): string[] => {
    const s = shapeOf(id);
    if (!s?.groupId) return [id];
    return shapes.filter((x) => x.groupId === s.groupId).map((x) => x.id);
  };
  const withGroups = (ids: string[]) => [...new Set(ids.flatMap(membersOf))];
  /** What a frame carries along when it moves: everything whose centre is inside it (and the tree, if its centre is). */
  const contentsOf = (frameId: string): string[] => {
    const f = shapeOf(frameId);
    if (!f) return [];
    const out = shapes.filter((s) => s.id !== f.id && !s.locked && insideFrame(f, s)).map((s) => s.id);
    if (root && layout.rootId) {
      const p = layout.placed.get(layout.rootId);
      if (p && insideFrame(f, p)) out.push(layout.rootId);
    }
    return out;
  };
  const withFrameContents = (ids: string[]) => [...new Set([...ids, ...ids.filter((id) => shapeOf(id)?.shape === "frame").flatMap(contentsOf)])];

  const groupSel = () => {
    const ids = selection.filter((id) => shapeOf(id));
    if (ids.length > 1) void changeMany(ids, { groupId: uuidv7() });
  };
  const ungroupSel = () => void changeMany(selection.filter((id) => shapeOf(id)?.groupId), { groupId: null });
  const toggleLock = (ids: string[]) => {
    const list = ids.filter((id) => shapeOf(id));
    if (!list.length) return;
    const lock = list.some((id) => !isLocked(id));
    void changeMany(list, { locked: lock });
    setToast(t(lock ? "mm.lockedToast" : "mm.unlockedToast"));
  };
  const toFront = (ids: string[]) => {
    let z = topZ();
    void changeMany(shapes.filter((s) => ids.includes(s.id)).map((s) => s.id), () => ({ z: z++ }));
  };
  const toBack = (ids: string[]) => {
    const list = shapes.filter((s) => ids.includes(s.id));
    let z = bottomZ() - list.length;
    void changeMany(list.map((s) => s.id), () => ({ z: z++ }));
  };
  const arrange = (mode: AlignMode | "dh" | "dv") => {
    const boxes = selection
      .map((id) => {
        const s = shapeOf(id);
        const b = s && !s.locked ? boxOf(id) : null;
        return b ? { id, x: b.x, y: b.y, w: b.w, h: b.h, dy: b.y - s!.y } : null;
      })
      .filter((b): b is NonNullable<typeof b> => b != null);
    if (boxes.length < 2) return;
    const out = mode === "dh" || mode === "dv" ? distributeBoxes(boxes, mode === "dh" ? "h" : "v") : alignBoxes(boxes, mode);
    const off = new Map(boxes.map((b) => [b.id, b.dy]));
    const pos = new Map(out.map((o) => [o.id, o]));
    void changeMany(boxes.map((b) => b.id), (r) => {
      const p = pos.get(r.id as string)!;
      return { x: Math.round(p.x), y: Math.round(p.y - (off.get(r.id as string) ?? 0)) };
    });
  };

  const toggleCollapse = async (id: string) => {
    const n = byId.get(id);
    if (!n || !(kids.get(id)?.length)) return;
    await run({ undo: [{ id, fields: { collapsed: n.collapsed } }], redo: [{ id, fields: { collapsed: !n.collapsed } }] });
    if (!n.collapsed && selected && selected !== id && subtreeIds(nodes, id).includes(selected)) setSelected(id);
  };

  const pickTool = (tl: Tool) => {
    if (editing) finishEdit();
    setLinkDraft(null);
    setMenu(null);
    setCtxMenu(null);
    setTool(tl);
    if (tl !== "select") setSelection([]);
  };
  const insertTemplate = (name: BoardTemplate) => {
    const made = buildTemplate(name, mapId, viewCentre(), topZ(), (k) => t(k));
    spawnMany(made);
    setTool("select");
    const sh = made.filter((i): i is BoardShape => i.kind === "shape");
    if (sh.length) zoomToBounds(boundsOf(sh.map((s) => ({ ...s, y: s.y - (s.shape === "frame" ? 15 : 0), h: s.h + (s.shape === "frame" ? 30 : 0) }))), false, 1);
  };

  // ---------- editing ----------
  const editRef = useRef<HTMLDivElement | null>(null);
  const liveText = useRef(""); // what is typed so far, still readable after the element is gone
  const finishing = useRef<string | null>(null); // blur and pointerdown can both end the same edit
  useLayoutEffect(() => {
    const el = editRef.current;
    finishing.current = null;
    if (!editing || !el) return;
    el.textContent = editing.text; // set once; while typing the DOM owns the text
    liveText.current = editing.text;
    measure();
    el.focus();
    const r = document.createRange();
    r.selectNodeContents(el);
    if (!editing.selectAll) r.collapse(false);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    // only on entering edit mode
  }, [editing]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Ends editing. Everything visible happens synchronously (so keys typed right after land in the
   *  next node); the database writes follow in order behind it. */
  const finishEdit = (then?: "child" | "sibling") => {
    if (!editing || finishing.current === editing.id) return;
    const id = editing.id;
    finishing.current = id;
    const item = itemById.get(id);
    if (editing.cell) {
      setEditing(null);
      canvasRef.current?.focus({ preventScroll: true });
      if (item?.kind === "shape") void change(id, { cells: encodeTable(cellTyped(item, editing.cell)) });
      return;
    }
    const max = item ? MAX_SHAPE_TEXT : MAX_NODE_TEXT;
    const text = (editRef.current?.innerText ?? liveText.current).replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
    setEditing(null);
    canvasRef.current?.focus({ preventScroll: true });
    const isFresh = fresh.current === id;
    if (isFresh) fresh.current = null;
    // an empty new node (or text box) is dropped again, together with its "create" history step;
    // empty sticky notes and shapes stay, they are useful as they are
    if (isFresh && !text && (!item || (item.kind === "shape" && item.shape === "text"))) {
      const last = history.current.past[history.current.past.length - 1];
      if (last?.redo[0]?.id === id) history.current.past.pop();
      bump((x) => x + 1);
      const gone = new Set([id, ...linksTouching(links, new Set([id])).map((l) => l.id)]);
      setGhosts((gs) => gs.filter((g) => g.id !== id));
      setGhostItems((gs) => gs.filter((g) => !gone.has(g.id)));
      setSelected(item ? null : (parentOf.get(id) ?? layout.rootId));
      for (const x of gone) void settled(x).then(() => patchNode(x, { deletedAt: Date.now() }));
      return;
    }
    if (isFresh) {
      // part of creating it: one undo removes the node
      setGhosts((gs) => gs.map((g) => (g.id === id ? { ...g, text } : g)));
      setGhostItems((gs) => gs.map((g) => (g.id === id ? { ...g, text } : g)));
      if (text) void settled(id).then(() => patchNode(id, { text }));
    } else if (text !== textOf(id) && (text || item)) {
      void change(id, { text });
    }
    if (then === "child" && byId.has(id)) void addChild(id);
    if (then === "sibling" && byId.has(id)) void addSibling(id);
  };

  // leaving the page mid-edit still saves the text (or drops a new node that was left empty)
  const finishRef = useRef(finishEdit);
  finishRef.current = finishEdit;
  useEffect(() => () => finishRef.current(), []);

  /** The table with the cell being typed into set to what is typed so far. */
  const cellTyped = (s: BoardShape, [r, c]: [number, number]): Table => {
    const text = (editRef.current?.innerText ?? liveText.current).replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_CELL_TEXT);
    return setCell(tableOf(s), r, c, text);
  };
  /** Tab / Shift+Tab in a table: save this cell and go to the next (a new row after the last cell). */
  const moveCell = (d: 1 | -1) => {
    if (!editing?.cell) return;
    const s = shapeOf(editing.id);
    if (!s) return;
    let tb = cellTyped(s, editing.cell);
    const n = tb.cols.length;
    let i = editing.cell[0] * n + editing.cell[1] + d;
    if (i < 0) i = 0;
    if (i >= tb.rows.length * n) tb = addRow(tb);
    if (i >= tb.rows.length * n) i = tb.rows.length * n - 1;
    finishing.current = editing.id; // the old cell's field goes away: its blur must not save again
    void change(s.id, { cells: encodeTable(tb) });
    const r = Math.floor(i / n), c = i % n;
    lastCell.current = { id: s.id, r, c };
    setEditing({ id: s.id, text: tb.rows[r]![c]!, selectAll: true, cell: [r, c] });
  };

  const onEditKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
    if (editing?.cell && e.key === "Tab") {
      e.preventDefault();
      return moveCell(e.shiftKey ? -1 : 1);
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      finishEdit(e.metaKey || e.ctrlKey ? "sibling" : undefined);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finishEdit("child");
    } else if (e.key === "Escape") {
      e.preventDefault();
      finishEdit();
    }
  };

  // ---------- search ----------
  const matches = useMemo(() => {
    const q = search?.q.trim().toLocaleLowerCase();
    if (!q) return [] as string[];
    const out: string[] = [];
    for (const p of layout.placed.values()) if (byId.get(p.id)?.text.toLocaleLowerCase().includes(q)) out.push(p.id);
    for (const s of shapes) if ((hasText(s.shape) ? s.text : s.shape === "table" ? tableText(tableOf(s)) : "").toLocaleLowerCase().includes(q)) out.push(s.id);
    for (const l of links) if (l.text.toLocaleLowerCase().includes(q)) out.push(l.id);
    return out;
  }, [search?.q, layout, byId, shapes, links]);
  const searchHit = search && matches.length ? matches[search.i % matches.length] : undefined;
  useEffect(() => {
    if (!searchHit) return;
    setSelected(searchHit);
    const l = itemById.get(searchHit);
    centerOn(l?.kind === "link" ? l.fromId : searchHit);
  }, [searchHit]); // eslint-disable-line react-hooks/exhaustive-deps
  const stepSearch = (d: number) => setSearch((s) => (s && matches.length ? { ...s, i: (s.i + d + matches.length) % matches.length } : s));

  // ---------- presenting frames ----------
  useLayoutEffect(() => {
    if (present == null) return;
    const f = frameList[present];
    if (!f) return setPresent(null);
    zoomToBounds(frameBounds(f), true, MAX_K);
  }, [present]); // eslint-disable-line react-hooks/exhaustive-deps
  const beforePresent = useRef<View | null>(null);
  const startPresent = (i = 0) => {
    if (!frameList.length) return setToast(t("mm.noFrames"));
    if (editing) finishEdit();
    setMenu(null);
    setSelection([]);
    setTool("select");
    beforePresent.current = viewRef.current;
    setPresent(i);
    canvasRef.current?.focus({ preventScroll: true });
    void editorRef.current?.requestFullscreen?.().catch(() => undefined);
  };
  const stopPresent = () => {
    setPresent(null);
    if (beforePresent.current) setView(beforePresent.current);
    if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    canvasRef.current?.focus();
  };

  // ---------- keyboard on the canvas ----------
  const navigate = (dir: "left" | "right" | "up" | "down") => {
    const cur = selected ? layout.placed.get(selected) : null;
    if (!cur) return setSelected(layout.rootId);
    const [ux, uy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[dir] as [number, number];
    let best: string | null = null;
    let score = Infinity;
    for (const p of layout.placed.values()) {
      if (p.id === cur.id) continue;
      const dx = p.x - cur.x, dy = p.y - cur.y;
      const along = dx * ux + dy * uy;
      if (along <= 4) continue;
      const across = Math.abs(dx * uy) + Math.abs(dy * ux);
      const s = along + across * 2.5;
      if (s < score) (score = s), (best = p.id);
    }
    if (best) setSelected(best);
  };

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    if (present != null) {
      e.preventDefault();
      if (e.key === "Escape") stopPresent();
      else if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) setPresent((p) => Math.min(frameList.length - 1, (p ?? 0) + 1));
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) setPresent((p) => Math.max(0, (p ?? 0) - 1));
      return;
    }
    const sel = selected && exists(selected) ? selected : null;
    const selItem = sel ? itemById.get(sel) : undefined;
    if (mod && key === "z") {
      e.preventDefault();
      void (e.shiftKey ? redo() : undo());
      return;
    }
    if (mod && key === "y") return e.preventDefault(), void redo();
    if (mod && key === "a") {
      e.preventDefault();
      setSelection([...shapes.filter((x) => !x.locked).map((x) => x.id), ...layout.placed.keys()]);
      return;
    }
    if (mod && key === "f") return e.preventDefault(), setSearch((s) => s ?? { q: "", i: 0 });
    if (mod && key === "c") return void (copySel() && e.preventDefault());
    if (mod && key === "x") return e.preventDefault(), void copySel(true);
    if (mod && key === "v") return schedulePaste();
    if (mod && key === "g") return e.preventDefault(), e.shiftKey ? ungroupSel() : groupSel();
    if (mod && e.shiftKey && key === "l") return e.preventDefault(), toggleLock(selection);
    if (mod && e.shiftKey && key === "r") return e.preventDefault(), turnBy(selection, 90);
    if (mod && e.key === "]") return e.preventDefault(), toFront(selection);
    if (mod && e.key === "[") return e.preventDefault(), toBack(selection);
    if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) {
        space.current = { held: true, used: false };
        setSpaceHeld(true);
      }
      return;
    }
    if (selection.length > 1) {
      if (mod && key === "d") return e.preventDefault(), void duplicateMany(selection);
      if (e.key === "Delete" || e.key === "Backspace") return e.preventDefault(), void removeMany(selection);
      if (e.key === "Escape") return setSelection([]);
      if (e.key.startsWith("Arrow") && !mod) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key] ?? [0, 0];
        void moveGroup(selection, dx!, dy!);
      }
      if (!mod) return;
    }
    if (mod && key === "d" && selItem?.kind === "shape") return e.preventDefault(), void duplicateMany([selItem.id]);
    if (mod && (e.key === "=" || e.key === "+")) return e.preventDefault(), zoomAt(1.2);
    if (mod && e.key === "-") return e.preventDefault(), zoomAt(1 / 1.2);
    if ((mod && e.key === "0") || (e.shiftKey && e.code === "Digit1")) return e.preventDefault(), fit();
    if (mod || e.altKey) return;
    if (e.key === "Escape") {
      setSelected(null);
      setMenu(null);
      setCtxMenu(null);
      setLinkDraft(null);
      setTool("select");
      return;
    }
    // single-key tools while nothing is selected
    if (!sel && !e.shiftKey && e.key.length === 1) {
      if (KEY_TOOLS[key]) return e.preventDefault(), pickTool(KEY_TOOLS[key]!);
      if (key === "s") return e.preventDefault(), pickTool(shapeKind);
      if (key === "i") return e.preventDefault(), fileRef.current?.click();
      if (key === "m" && !layout.rootId) return e.preventDefault(), pickTool("topic");
    }
    if (selItem) {
      const locked = selItem.kind === "shape" && selItem.locked;
      if (e.key === "Delete" || e.key === "Backspace") return e.preventDefault(), locked ? setToast(t("mm.isLocked")) : void remove(selItem.id);
      if (e.key === "Enter" || e.key === "F2") return e.preventDefault(), startEdit(selItem.id);
      if (selItem.kind === "shape" && e.key.startsWith("Arrow")) {
        e.preventDefault();
        if (locked) return;
        const d = e.shiftKey ? 10 : 1;
        const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key] ?? [0, 0];
        void change(selItem.id, { x: selItem.x + dx!, y: selItem.y + dy! });
        return;
      }
    } else {
      switch (e.key) {
        case "Tab":
          e.preventDefault();
          if (sel ?? layout.rootId) void addChild((sel ?? layout.rootId)!);
          else addTopic(viewCentre());
          return;
        case "Enter":
          e.preventDefault();
          if (sel) void addSibling(sel);
          else setSelected(layout.rootId);
          return;
        case "Delete":
        case "Backspace":
          if (sel) (e.preventDefault(), void remove(sel));
          return;
        case "F2":
          if (sel) (e.preventDefault(), startEdit(sel));
          return;
        case "ArrowLeft": case "ArrowRight": case "ArrowUp": case "ArrowDown":
          e.preventDefault();
          navigate(e.key.slice(5).toLowerCase() as "left");
          return;
      }
    }
    // typing starts editing the selected node/shape with that character (like a spreadsheet cell)
    if (sel && e.key.length === 1 && !e.nativeEvent.isComposing && canEdit(sel)) {
      e.preventDefault();
      startEdit(sel, e.key);
    }
  };

  // ---------- pointer: pan, pinch, select, move, resize, connect, draw ----------
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    pan?: { sx: number; sy: number; vx: number; vy: number; moved: boolean };
    pinch?: { d: number; mx: number; my: number; v: View };
    node?: { id: string; sx: number; sy: number; moved: boolean; wasSelected: boolean };
    shape?: { id: string; sx: number; sy: number; orig: Rect; moved: boolean; wasSelected: boolean; others: CoreRect[]; mh: number; cell?: [number, number] };
    resize?: { id: string; handle: Handle; sx: number; sy: number; orig: Rect; keep: boolean; rot: number };
    rotate?: { id: string; c: Pt; a0: number; r0: number };
    pin?: { id: string; sx: number; sy: number; at: Pt; moved: boolean };
    colDrag?: { id: string; i: number; sx: number; sy: number; table: Table; w: number; rot: number };
    link?: { from: string; sx: number; sy: number; moved: boolean; dir?: Dir };
    group?: { sx: number; sy: number; ids: string[]; moved: boolean; clickId: string; wasSelected: boolean; kind: GroupKind; start?: CoreRect; others: CoreRect[] };
    marquee?: { sx: number; sy: number; base: string[]; moved: boolean };
    create?: { kind: PlaceKind; sx: number; sy: number; at: Pt; moved: boolean };
    ink?: Pt[];
    erase?: Set<string>;
    hold?: ReturnType<typeof setTimeout>;
    lastTap?: { id: string; at: number };
  }>({ pointers: new Map() });
  /** Space held down: dragging pans (like the hand tool). A short press without dragging collapses a node. */
  const space = useRef({ held: false, used: false });
  const [spaceHeld, setSpaceHeld] = useState(false);

  /** Shapes and visible nodes touched by a rectangle in screen coordinates (frames only when fully inside). */
  const hitsIn = (x1: number, y1: number, x2: number, y2: number): string[] => {
    const a = toMap(Math.min(x1, x2), Math.min(y1, y2));
    const b = toMap(Math.max(x1, x2), Math.max(y1, y2));
    const overlaps = (cx: number, cy: number, w: number, h: number) => cx + w / 2 >= a.x && cx - w / 2 <= b.x && cy + h / 2 >= a.y && cy - h / 2 <= b.y;
    const encloses = (cx: number, cy: number, w: number, h: number) => cx - w / 2 >= a.x && cx + w / 2 <= b.x && cy - h / 2 >= a.y && cy + h / 2 <= b.y;
    const out: string[] = [];
    for (const sh of shapes) {
      if (sh.locked) continue;
      const b0 = boxOf(sh.id);
      const bx = b0 && aabb(b0);
      if (bx && (sh.shape === "frame" ? encloses : overlaps)(bx.x, bx.y, bx.w, bx.h)) out.push(sh.id);
    }
    for (const pl of layout.placed.values()) if (overlaps(pl.x, pl.y, pl.w, pl.h)) out.push(pl.id);
    return withGroups(out);
  };
  const toggleSel = (ids: string[]) =>
    setSelection((cur) => (ids.every((id) => cur.includes(id)) ? cur.filter((x) => !ids.includes(x)) : [...new Set([...cur, ...ids])]));

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toMap = (x: number, y: number) => {
    const v = viewRef.current;
    return { x: (x - v.x) / v.k, y: (y - v.y) / v.k };
  };

  /** The shape (front-most first) or node under a map point; frames do not count (arrows do not attach to them). */
  const itemAt = (pt: Pt, except?: string): string | null => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i]!;
      if (s.id === except || s.shape === "frame") continue;
      const b = boxOf(s.id);
      if (b && hitBox(b, pt, 6)) return s.id;
    }
    for (const p of layout.placed.values()) {
      if (p.id === except) continue;
      if (Math.abs(pt.x - p.x) <= p.w / 2 + 6 && Math.abs(pt.y - p.y) <= p.h / 2 + 6) return p.id;
    }
    return null;
  };
  /** Drawings the eraser touches at a map point. */
  const inkAt = (pt0: Pt, radius: number): string[] => {
    const out: string[] = [];
    for (const s of shapes) {
      if (s.shape !== "ink" || s.locked) continue;
      const q = s.rotation ? rotatePoint(pt0.x - s.x, pt0.y - s.y, -s.rotation) : null;
      const pt = q ? { x: s.x + q.x, y: s.y + q.y } : pt0;
      if (Math.abs(pt.x - s.x) > s.w / 2 + radius || Math.abs(pt.y - s.y) > s.h / 2 + radius) continue;
      const pts = decodeInk(s.points, s.w, s.h).map((p) => ({ x: p.x + s.x - s.w / 2, y: p.y + s.y - s.h / 2 }));
      const r = radius + (s.strokeWidth ?? 3) / 2;
      if (pts.some((p, i) => segDist(pt, p, pts[Math.min(i + 1, pts.length - 1)]!) <= r)) out.push(s.id);
    }
    return out;
  };
  /** Boxes the moving items can line up with (smart guides). */
  const snapTargets = (moving: Set<string>, withTree: boolean): CoreRect[] => {
    const out: CoreRect[] = [];
    for (const s of shapes) {
      if (moving.has(s.id) || s.shape === "ink") continue;
      const b = boxOf(s.id);
      if (b) out.push(b);
    }
    if (withTree) for (const p of layout.placed.values()) out.push(p);
    return out;
  };

  const dropAt = (id: string, sx: number, sy: number): Drop => {
    const { x, y } = toMap(sx, sy);
    const banned = new Set(subtreeIds(nodes, id));
    for (const p of layout.placed.values()) {
      if (banned.has(p.id)) continue;
      if (Math.abs(x - p.x) > p.w / 2 + 6 || Math.abs(y - p.y) > p.h / 2 + 6) continue;
      if (p.depth === 0) return { kind: "child", target: p.id };
      const rel = (y - (p.y - p.h / 2)) / p.h;
      return { kind: rel < 0.28 ? "before" : rel > 0.72 ? "after" : "child", target: p.id };
    }
    // empty space: a main branch can be moved to the other side / reordered among main branches
    if (parentOf.get(id) === layout.rootId && layout.rootId) {
      const side: Side = x < (layout.placed.get(layout.rootId)?.x ?? 0) ? "left" : "right";
      const mains = (kids.get(layout.rootId) ?? [])
        .filter((n) => n.id !== id && sideOf(layout, n.id) === side)
        .map((n) => ({ n, y: layout.placed.get(n.id)!.y }))
        .sort((a, b) => a.y - b.y);
      const i = mains.findIndex((m) => m.y > y);
      const prev = i === -1 ? mains[mains.length - 1] : mains[i - 1];
      const next = i === -1 ? undefined : mains[i];
      return { kind: "side", side, order: orderBetween(prev?.n.order, next?.n.order) };
    }
    return null;
  };

  const doDrop = async (id: string, drop: Drop) => {
    if (!drop) return;
    const n = byId.get(id);
    if (!n) return;
    if (drop.kind === "side") return change(id, { parentId: layout.rootId, order: drop.order, side: drop.side });
    const target = drop.target;
    if (drop.kind === "child") {
      if (!canReparent(nodes, id, target)) return;
      const list = (kids.get(target) ?? []).filter((x) => x.id !== id);
      if (byId.get(target)?.collapsed) await patchNode(target, { collapsed: false });
      return change(id, { parentId: target, order: orderBetween(list[list.length - 1]?.order, undefined), side: null });
    }
    const pid = parentOf.get(target);
    if (!pid || !canReparent(nodes, id, pid)) return;
    const list = (kids.get(pid) ?? []).filter((x) => x.id !== id);
    const i = list.findIndex((x) => x.id === target);
    const order = drop.kind === "before" ? orderBetween(list[i - 1]?.order, list[i]!.order) : orderBetween(list[i]!.order, list[i + 1]?.order);
    const side = pid === layout.rootId ? sideOf(layout, target) : null;
    return change(id, { parentId: pid, order, side });
  };

  /** Starts an arrow from an item: it follows the pointer until it is dropped on another item. */
  const beginLink = (from: string, at: Pt) => {
    setSelected(null);
    setMenu(null);
    setLinkDraft({ from, ...toMap(at.x, at.y), over: null });
  };

  /** Starts dragging several items together. */
  const startGroup = (p: Pt, ids: string[], clickId: string, kind: GroupKind, wasSelected: boolean) => {
    const moving = ids.filter((id) => !isLocked(id));
    const tree = moving.some((id) => byId.has(id));
    const boxes = moving.map((id) => (shapeOf(id) ? boxOf(id) : null)).filter((b): b is Box => b != null);
    const bb = boxes.length ? boundsOf(boxes) : null;
    gesture.current.group = {
      sx: p.x, sy: p.y, ids: moving, moved: false, clickId, wasSelected, kind,
      start: bb && !tree ? { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2, w: bb.maxX - bb.minX, h: bb.maxY - bb.minY } : undefined,
      others: tree ? [] : snapTargets(new Set(moving), true),
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (target.closest(".mm-editing, .mm-ui, .mm-url")) return;
    if (editing) finishEdit();
    setMenu(null);
    setCtxMenu(null);
    const toggle = target.closest<HTMLElement>("[data-toggle]");
    if (toggle && present == null) {
      void toggleCollapse(toggle.dataset.toggle!);
      return;
    }
    if (e.button !== 0 && e.button !== 1 && e.pointerType === "mouse") return;
    canvasRef.current!.focus({ preventScroll: true });
    canvasRef.current!.setPointerCapture(e.pointerId);
    const g = gesture.current;
    const p = local(e);
    g.pointers.set(e.pointerId, p);
    if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      g.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: viewRef.current };
      g.pan = g.node = g.shape = g.resize = g.rotate = g.colDrag = g.pin = g.link = g.group = g.marquee = g.create = g.ink = g.erase = undefined;
      setTableLive(null);
      clearTimeout(g.hold);
      setDrag(null);
      setLive(null);
      setGroup(null);
      setMarquee(null);
      setCreating(null);
      setStroke(null);
      setGuides([]);
      return;
    }
    const mp = toMap(p.x, p.y);
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;

    // the hand tool, a held Space, the middle mouse button or a presentation pan wherever you press
    if (tool === "hand" || e.button === 1 || space.current.held || present != null) {
      if (space.current.held) space.current.used = true;
      e.preventDefault();
      g.pan = { sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: present == null };
      return;
    }

    // second click of a click-to-connect arrow
    if (linkDraft && !g.link) {
      const over = itemAt(mp, linkDraft.from);
      if (over) addLink(linkDraft.from, over);
      setLinkDraft(null);
      if (tool === "link") setTool("select");
      return;
    }
    if (tool === "pen") {
      e.preventDefault();
      g.ink = [mp];
      setStroke([mp]);
      return;
    }
    if (tool === "eraser") {
      e.preventDefault();
      g.erase = new Set(inkAt(mp, 8 / viewRef.current.k));
      setErased(new Set(g.erase));
      return;
    }
    const pinEl = target.closest<HTMLElement>("[data-pin]");
    if (pinEl) {
      const c = itemById.get(pinEl.dataset.pin!);
      if (c?.kind === "shape") g.pin = { id: c.id, sx: p.x, sy: p.y, at: pinAt(c), moved: false };
      return;
    }
    if (tool === "comment") {
      e.preventDefault();
      addComment(mp);
      setTool("select");
      return;
    }
    const rotEl = target.closest<HTMLElement>("[data-rotate]");
    if (rotEl) {
      const s = shapeOf(rotEl.dataset.rotate!);
      if (s && !s.locked) {
        const c = { x: s.x, y: s.y }; // items turn around their stored centre
        g.rotate = { id: s.id, c, a0: handleAngle(c, mp), r0: s.rotation ?? 0 };
      }
      return;
    }
    const colEl = target.closest<HTMLElement>("[data-colresize]");
    if (colEl) {
      const s = shapeOf(colEl.dataset.for!);
      if (s && !s.locked) g.colDrag = { id: s.id, i: Number(colEl.dataset.colresize), sx: p.x, sy: p.y, table: tableOf(s), w: s.w, rot: s.rotation ?? 0 };
      return;
    }
    const handle = target.closest<HTMLElement>("[data-handle]");
    if (handle) {
      const id = handle.dataset.for!;
      const s = shapeOf(id);
      if (s && !s.locked) g.resize = { id, handle: handle.dataset.handle as Handle, sx: p.x, sy: p.y, orig: shapeRect(s), keep: keepsAspect(s.shape), rot: s.rotation ?? 0 };
      return;
    }
    const dot = target.closest<HTMLElement>("[data-connect]");
    if (dot) {
      g.link = { from: dot.dataset.connect!, sx: p.x, sy: p.y, moved: false, dir: dot.dataset.dir as Dir };
      return;
    }
    if (tool === "link") {
      const from = itemAt(mp);
      if (from) {
        g.link = { from, sx: p.x, sy: p.y, moved: false };
        beginLink(from, p);
      } else {
        g.pan = { sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
      }
      return;
    }
    if (tool === "topic") {
      e.preventDefault();
      addTopic(mp);
      setTool("select");
      return;
    }
    if (tool !== "select") {
      e.preventDefault(); // keep the browser from moving focus back to the canvas after the shape opens for typing
      if (tool === "stamp") {
        addShape("stamp", mp);
        return; // stamps keep stamping until Esc or another tool
      }
      g.create = { kind: tool, sx: p.x, sy: p.y, at: mp, moved: false };
      return;
    }
    const linkEl = target.closest<SVGElement | HTMLElement>("[data-link]");
    if (linkEl) {
      const id = linkEl.dataset.link!;
      const now = Date.now();
      if (additive) return toggleSel([id]);
      if (selected === id || (g.lastTap?.id === id && now - g.lastTap.at < 350)) startEdit(id);
      else setSelected(id);
      g.lastTap = { id, at: now };
      return;
    }
    const frameEl = target.closest<HTMLElement>("[data-frame]");
    const shapeEl = target.closest<HTMLElement | SVGElement>("[data-shape]");
    if (frameEl || shapeEl) {
      const id = frameEl ? frameEl.dataset.frame! : shapeEl!.dataset.shape!;
      const s = shapeOf(id);
      if (!s) return;
      const members = membersOf(id);
      if (additive) return toggleSel(members);
      if (s.locked) return setSelection(members);
      if (e.altKey) {
        // ⌥-drag leaves the original in place and moves a copy
        const src = selSet.has(id) ? selection : members;
        const copies = duplicateMany(src, 0, 0);
        if (copies.length) startGroup(p, copies, copies[0]!, "dup", false);
        return;
      }
      if (selection.length > 1 && selSet.has(id)) return startGroup(p, withFrameContents(selection), id, "sel", true);
      if (members.length > 1) {
        setSelection(members);
        return startGroup(p, withFrameContents(members), id, "members", false);
      }
      if (s.shape === "frame") {
        const was = selected === id;
        setSelected(id);
        return startGroup(p, [id, ...contentsOf(id)], id, "frame", was);
      }
      const b = boxOf(id);
      const cellAt = target.closest<HTMLElement>("[data-cell]")?.dataset.cell?.split(",").map(Number) as [number, number] | undefined;
      g.shape = { id, sx: p.x, sy: p.y, orig: shapeRect(s), moved: false, wasSelected: selected === id, others: snapTargets(new Set([id]), true), mh: b?.h ?? s.h, cell: cellAt };
      setSelected(id);
      return;
    }
    const nodeEl = target.closest<HTMLElement>("[data-node]");
    if (nodeEl) {
      const id = nodeEl.dataset.node!;
      if (additive) return toggleSel([id]);
      if (selection.length > 1 && selSet.has(id)) return startGroup(p, withFrameContents(selection), id, "sel", true);
      if (id === layout.rootId) {
        // dragging the centre moves the whole tree
        const was = selected === id;
        setSelected(id);
        return startGroup(p, [id], id, "root", was);
      }
      g.node = { id, sx: p.x, sy: p.y, moved: false, wasSelected: selected === id };
      setSelected(id);
    } else if (e.pointerType === "mouse") {
      // dragging on empty board draws a selection box (Shift/⌘ adds to what is selected)
      g.marquee = { sx: p.x, sy: p.y, base: additive ? selection : [], moved: false };
    } else {
      // touch: a drag pans; pressing still for a moment starts a selection box instead
      g.pan = { sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
      clearTimeout(g.hold);
      g.hold = setTimeout(() => {
        if (!g.pan || g.pan.moved || g.pointers.size !== 1) return;
        g.pan = undefined;
        g.marquee = { sx: p.x, sy: p.y, base: [], moved: true };
        setMarquee({ x1: p.x, y1: p.y, x2: p.x, y2: p.y });
        navigator.vibrate?.(12);
      }, 450);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    const p = local(e);
    const mp = toMap(p.x, p.y);
    lastPointer.current = mp;
    if (!g.pointers.has(e.pointerId)) {
      // click-to-connect: the arrow follows the (hovering) mouse
      if (linkDraft) setLinkDraft({ ...linkDraft, ...mp, over: itemAt(mp, linkDraft.from) });
      return;
    }
    g.pointers.set(e.pointerId, p);
    if (g.pinch && g.pointers.size >= 2) {
      const [a, b] = [...g.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const s = g.pinch.v;
      const k = clampK(s.k * (d / g.pinch.d));
      // keep the map point under the starting midpoint under the current midpoint
      setView({ k, x: mx - ((g.pinch.mx - s.x) * k) / s.k, y: my - ((g.pinch.my - s.y) * k) / s.k });
      return;
    }
    const k = viewRef.current.k;
    const snapping = !e.metaKey && !e.ctrlKey; // hold ⌘ to place freely
    if (g.ink) {
      const last = g.ink[g.ink.length - 1]!;
      if (Math.hypot(mp.x - last.x, mp.y - last.y) * k < 1.5) return;
      g.ink.push(mp);
      setStroke([...g.ink]);
    } else if (g.erase) {
      const hit = inkAt(mp, 8 / k);
      if (hit.some((id) => !g.erase!.has(id))) {
        for (const id of hit) g.erase.add(id);
        setErased(new Set(g.erase));
      }
    } else if (g.create) {
      if (!g.create.moved && Math.hypot(p.x - g.create.sx, p.y - g.create.sy) < 5) return;
      g.create.moved = true;
      const a = g.create.at;
      let w = Math.abs(mp.x - a.x), h = Math.abs(mp.y - a.y);
      if (e.shiftKey || g.create.kind === "sticky") w = h = Math.max(w, h);
      w = Math.max(w, 40);
      h = Math.max(h, g.create.kind === "text" ? 40 : 28);
      const sx = mp.x < a.x ? -1 : 1, sy = mp.y < a.y ? -1 : 1;
      setCreating({ kind: g.create.kind, x: a.x + (sx * w) / 2, y: a.y + (sy * h) / 2, w, h });
    } else if (g.pin) {
      const pg = g.pin;
      if (!pg.moved && Math.hypot(p.x - pg.sx, p.y - pg.sy) < 4) return;
      pg.moved = true;
      setPinLive({ id: pg.id, x: pg.at.x + (p.x - pg.sx) / k, y: pg.at.y + (p.y - pg.sy) / k });
    } else if (g.rotate) {
      const ro = g.rotate;
      const s = shapeOf(ro.id);
      const raw = ro.r0 + handleAngle(ro.c, mp) - ro.a0;
      // Shift turns in 15° steps; otherwise it settles on the right angles when close
      if (s) setLive({ id: s.id, x: s.x, y: s.y, w: s.w, h: s.h, rot: e.shiftKey ? snapAngle(raw, 15) : snapAngle(raw) });
    } else if (g.colDrag) {
      const c = g.colDrag;
      const d = rotatePoint((p.x - c.sx) / k, (p.y - c.sy) / k, -c.rot);
      setTableLive({ id: c.id, t: resizeCol(c.table, c.i, d.x, c.w) });
    } else if (g.resize) {
      const r = resizeTurned(g.resize.orig, g.resize.rot, g.resize.handle, (p.x - g.resize.sx) / k, (p.y - g.resize.sy) / k, g.resize.keep || e.shiftKey, g.resize.keep ? { w: 16, h: 16 } : undefined);
      setLive({ id: g.resize.id, ...r });
    } else if (g.link) {
      if (!g.link.moved && Math.hypot(p.x - g.link.sx, p.y - g.link.sy) > 6) {
        g.link.moved = true;
        if (!linkDraft) beginLink(g.link.from, p);
      }
      if (g.link.moved) setLinkDraft({ from: g.link.from, ...mp, over: itemAt(mp, g.link.from) });
    } else if (g.shape) {
      if (!g.shape.moved && Math.hypot(p.x - g.shape.sx, p.y - g.shape.sy) < 4) return;
      g.shape.moved = true;
      const o = g.shape.orig;
      let x = o.x + (p.x - g.shape.sx) / k, y = o.y + (p.y - g.shape.sy) / k;
      let lines: Guide[] = [];
      if (snapping) {
        const sn = snapMove({ x, y: y - o.h / 2 + g.shape.mh / 2, w: o.w, h: g.shape.mh }, g.shape.others, 6 / k);
        x += sn.dx;
        y += sn.dy;
        lines = sn.guides;
      }
      setGuides(lines);
      setLive({ id: g.shape.id, w: o.w, h: o.h, x: Math.round(x), y: Math.round(y) });
    } else if (g.group) {
      if (!g.group.moved && Math.hypot(p.x - g.group.sx, p.y - g.group.sy) < 4) return;
      g.group.moved = true;
      let dx = (p.x - g.group.sx) / k, dy = (p.y - g.group.sy) / k;
      let lines: Guide[] = [];
      if (snapping && g.group.start) {
        const st = g.group.start;
        const sn = snapMove({ ...st, x: st.x + dx, y: st.y + dy }, g.group.others, 6 / k);
        dx += sn.dx;
        dy += sn.dy;
        lines = sn.guides;
      }
      setGuides(lines);
      setGroup({ dx, dy, tree: g.group.ids.some((id) => byId.has(id)), ids: new Set(g.group.ids) });
    } else if (g.marquee) {
      if (Math.hypot(p.x - g.marquee.sx, p.y - g.marquee.sy) > 3) g.marquee.moved = true;
      if (!g.marquee.moved) return;
      setMarquee({ x1: g.marquee.sx, y1: g.marquee.sy, x2: p.x, y2: p.y });
      const hits = hitsIn(g.marquee.sx, g.marquee.sy, p.x, p.y);
      setSelection([...new Set([...g.marquee.base, ...hits])]);
    } else if (g.pan) {
      if (Math.hypot(p.x - g.pan.sx, p.y - g.pan.sy) > 6) clearTimeout(g.hold);
      if (Math.hypot(p.x - g.pan.sx, p.y - g.pan.sy) > 3) g.pan.moved = true;
      setView((v) => ({ ...v, x: g.pan!.vx + p.x - g.pan!.sx, y: g.pan!.vy + p.y - g.pan!.sy }));
    } else if (g.node) {
      if (!g.node.moved && Math.hypot(p.x - g.node.sx, p.y - g.node.sy) < 6) return;
      g.node.moved = true;
      setDrag({ id: g.node.id, x: p.x, y: p.y, drop: dropAt(g.node.id, p.x, p.y) });
    }
  };

  const commitRect = (id: string, r: Rect) => {
    const s = itemById.get(id);
    if (s?.kind !== "shape") return;
    const fields: NodePatch = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
    setOptim((m) => new Map(m).set(id, { ...m.get(id), ...fields }));
    setLive(null);
    void change(id, fields);
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.delete(e.pointerId);
    const cancelled = e.type !== "pointerup";
    clearTimeout(g.hold);
    setGuides([]);
    if (g.pinch) {
      if (g.pointers.size < 2) g.pinch = undefined;
      return;
    }
    if (g.ink) {
      const pts = g.ink;
      g.ink = undefined;
      setStroke(null);
      const width = pen.brush === "marker" ? pen.width * 3 : pen.width;
      const enc = !cancelled ? encodeInk(simplifyLine(pts, 0.6 / viewRef.current.k), width) : null;
      if (enc) {
        spawnItem(makeShape("ink", { x: enc.x, y: enc.y }, { w: enc.w, h: enc.h, points: enc.points, color: pen.color, strokeWidth: width, brush: pen.brush }), false, false);
      }
    } else if (g.erase) {
      const ids = [...g.erase];
      g.erase = undefined;
      if (ids.length && !cancelled) void removeMany(ids).finally(() => setErased(new Set()));
      else setErased(new Set());
    } else if (g.create) {
      const c = g.create;
      g.create = undefined;
      if (!cancelled) {
        if (c.moved && creating) addShape(c.kind, creating, creating);
        else addShape(c.kind, c.at);
      }
      setCreating(null);
      setTool("select");
    } else if (g.pin) {
      const pg = g.pin;
      g.pin = undefined;
      const at = pinLive?.id === pg.id ? { x: pinLive.x, y: pinLive.y } : null;
      if (pg.moved && at && !cancelled) {
        const f = pinFields(at);
        setOptim((m) => new Map(m).set(pg.id, { ...m.get(pg.id), ...f }));
        void change(pg.id, f);
      } else if (!pg.moved) {
        if (openCmt === pg.id) closeComment();
        else (closeComment(), setOpenCmt(pg.id));
      }
      setPinLive(null);
    } else if (g.rotate) {
      const ro = g.rotate;
      g.rotate = undefined;
      const rot = live?.id === ro.id ? live.rot : undefined;
      setLive(null);
      if (rot != null && !cancelled) void change(ro.id, { rotation: normDeg(rot) || null });
    } else if (g.colDrag) {
      const c = g.colDrag;
      g.colDrag = undefined;
      setTableLive(null);
      if (tableLive?.id === c.id && !cancelled) void change(c.id, { cells: encodeTable(tableLive.t) });
    } else if (g.resize) {
      const r = g.resize;
      g.resize = undefined;
      if (live?.id === r.id && !cancelled) commitRect(r.id, live);
      else setLive(null);
    } else if (g.link) {
      const l = g.link;
      g.link = undefined;
      const mp = toMap(local(e).x, local(e).y);
      if (cancelled) setLinkDraft(null);
      else if (l.moved) {
        const over = itemAt(mp, l.from);
        setLinkDraft(null);
        // dropped on another item: connect; dropped on empty board: make a new item there, connected
        if (over) addLink(l.from, over);
        else if (Math.hypot(mp.x - (boxOf(l.from)?.x ?? mp.x), mp.y - (boxOf(l.from)?.y ?? mp.y)) > 40) growFrom(l.from, { at: mp });
        if (tool === "link") setTool("select");
      } else if (l.dir) {
        // a click on a side dot adds a connected copy on that side
        growFrom(l.from, { dir: l.dir });
      }
      // a click (no drag) with the arrow tool leaves the arrow following the pointer until the next click
    } else if (g.shape) {
      const s = g.shape;
      g.shape = undefined;
      if (s.moved) {
        if (live?.id === s.id && !cancelled) commitRect(s.id, live);
        else setLive(null);
      } else {
        const now = Date.now();
        const dbl = g.lastTap && g.lastTap.id === s.id && now - g.lastTap.at < 350;
        g.lastTap = { id: s.id, at: now };
        if (s.wasSelected || dbl) {
          if (s.cell) startCell(s.id, s.cell[0], s.cell[1]);
          else startEdit(s.id);
        }
      }
    } else if (g.node) {
      const n = g.node;
      g.node = undefined;
      if (n.moved) {
        const d = drag;
        setDrag(null);
        if (d && !cancelled) void doDrop(n.id, dropAt(n.id, local(e).x, local(e).y));
      } else {
        const now = Date.now();
        const dbl = g.lastTap && g.lastTap.id === n.id && now - g.lastTap.at < 350;
        g.lastTap = { id: n.id, at: now };
        if (n.wasSelected || dbl) startEdit(n.id);
      }
    } else if (g.group) {
      const gr = g.group;
      g.group = undefined;
      if (gr.moved) {
        // the moved positions are shown at once (optimistic), so clearing the drag offset does not flicker
        if (group && !cancelled) void moveGroup(gr.ids, group.dx, group.dy);
        else if (gr.kind === "dup") void undo();
        setGroup(null);
      } else if (gr.kind === "dup") {
        void undo(); // ⌥-click without dragging: no copy
      } else if (gr.kind === "sel") {
        setSelection(membersOf(gr.clickId)); // a plain click inside a selection selects just that item (or its group)
      } else if (gr.kind === "frame" || gr.kind === "root") {
        const now = Date.now();
        const dbl = g.lastTap && g.lastTap.id === gr.clickId && now - g.lastTap.at < 350;
        g.lastTap = { id: gr.clickId, at: now };
        if (gr.wasSelected || dbl) startEdit(gr.clickId);
      }
    } else if (g.marquee) {
      if (!g.marquee.moved && !g.marquee.base.length) setSelection([]);
      g.marquee = undefined;
      setMarquee(null);
    } else if (g.pan) {
      if (!g.pan.moved) {
        if (present != null) setPresent((i) => Math.min(frameList.length - 1, (i ?? 0) + 1));
        else setSelected(null);
      }
      g.pan = undefined;
    }
  };

  const onContextMenu = (e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (editing || present != null) return;
    const p = local(e);
    const el = e.target as Element;
    const id =
      el.closest<HTMLElement>("[data-frame]")?.dataset.frame ??
      (el.closest("[data-shape]") as HTMLElement | null)?.dataset.shape ??
      el.closest<HTMLElement>("[data-node]")?.dataset.node ??
      (el.closest("[data-link]") as HTMLElement | null)?.dataset.link ??
      null;
    if (id && !selSet.has(id)) setSelection(membersOf(id));
    if (!id) setSelection([]);
    setMenu(null);
    setCtxMenu({ x: p.x, y: p.y, at: toMap(p.x, p.y), on: id });
  };

  // wheel: pinch-zoom on a trackpad (ctrl) or a mouse wheel zooms; two-finger scroll pans
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest(".mm-ui")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
      if (e.ctrlKey || e.metaKey || mouseWheel) {
        const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022) * (e.deltaMode === 1 ? 16 : 1));
        zoomAt(f, e.clientX - r.left, e.clientY - r.top);
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // something that disappeared (deleted here or on another device) cannot stay selected
  useEffect(() => {
    if (selection.some((id) => !byId.has(id) && !itemById.has(id))) setSelection((cur) => cur.filter((id) => byId.has(id) || itemById.has(id)));
    if (editing && !byId.has(editing.id) && !itemById.has(editing.id)) setEditing(null);
  }, [byId, itemById, selection, editing]);

  const [renaming, setRenaming] = useState<string | null>(null);
  /** Renames the map; with a centre topic, its text is the title, so it changes too. */
  const commitRename = () => {
    const name = (renaming ?? "").trim();
    setRenaming(null);
    if (!name || name === title) return;
    if (root) void change(root.id, { text: name.slice(0, MAX_NODE_TEXT) });
    void setMapTitle(mapId, name);
  };

  const fileName = () => (title || "mind-map").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "mind-map";
  const markdown = () => {
    const notes = shapes.filter((s) => hasText(s.shape) && s.shape !== "frame" && s.text.trim()).map((s) => `- ${s.text.replace(/\s*\n\s*/g, " ").trim()}`);
    return (root ? mindMapToMarkdown(nodes) : `# ${title}\n`) + (notes.length ? `\n## ${t("mm.boardNotes")}\n\n${notes.join("\n")}\n` : "");
  };
  const exportMd = () => {
    download(`${fileName()}.md`, "text/markdown", markdown());
    setMenu(null);
  };
  const copyOutline = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setToast(t("mm.copied"));
    } catch {
      setToast(t("mm.copyFailed"));
    }
    setMenu(null);
  };

  // ---------- render ----------
  const selNode = selected ? byId.get(selected) : undefined;
  const selPlaced = selected ? layout.placed.get(selected) : undefined;
  const selItem = selected ? itemById.get(selected) : undefined;
  const dragged = drag ? new Set(subtreeIds(nodes, drag.id)) : null;
  const hasKids = (id: string) => (kids.get(id)?.length ?? 0) > 0;
  const linkTarget = linkDraft?.over ?? null;

  // arrows: computed in map coordinates, drawn in an SVG just big enough to hold them
  const drawn = links
    .map((l) => {
      const a = boxOf(l.fromId), b = boxOf(l.toId);
      const path = a && b ? linkPath(a, b, l.route ?? "straight") : null;
      return path ? { l, path } : null;
    })
    .filter((x): x is { l: BoardLink; path: LinkPath } => x != null);
  let draft: { x1: number; y1: number; x2: number; y2: number } | null = null;
  if (linkDraft) {
    const a = boxOf(linkDraft.from);
    const overBox = linkTarget ? boxOf(linkTarget) : null;
    if (a) {
      const end = overBox ? boundaryPoint(overBox, a, 4) : { x: linkDraft.x, y: linkDraft.y };
      const s = boundaryPoint(a, end, 4);
      draft = { x1: s.x, y1: s.y, x2: end.x, y2: end.y };
    }
  }
  const svgBox = (() => {
    const pts: Pt[] = [];
    for (const { path } of drawn) {
      pts.push({ x: path.x1, y: path.y1 }, { x: path.x2, y: path.y2 }, path.mid);
      const c = path.d.split("C")[1];
      if (c) {
        const n = c.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push({ x: n[i]!, y: n[i + 1]! });
      }
    }
    if (draft) pts.push({ x: draft.x1, y: draft.y1 }, { x: draft.x2, y: draft.y2 });
    if (!pts.length) return null;
    const b = boundsOf(pts.map((p) => ({ ...p, w: 0, h: 0 })));
    const pad = 40;
    return { x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + pad * 2, h: b.maxY - b.minY + pad * 2 };
  })();

  const editable = (id: string, placeholder: string) => (
    <div
      ref={editRef}
      className="mm-text"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-label={t("mm.nodeText")}
      onKeyDown={onEditKey}
      onInput={(e) => {
        liveText.current = e.currentTarget.innerText;
        measure();
      }}
      onBlur={() => finishEdit()}
      data-placeholder={placeholder}
      data-for={id}
    />
  );
  const regEl = (id: string) => (el: HTMLDivElement | null) => {
    if (el) nodeEls.current.set(id, el);
    else nodeEls.current.delete(id);
  };

  /** A toolbar button that opens a menu above it. */
  const menuBtn = (id: string, icon: ReactNode, label: string, body: () => ReactNode, cls = "") => (
    <div className={`mm-menu-wrap ${cls}`}>
      <button className="mm-tool" onClick={() => setMenu(menu === id ? null : id)} aria-expanded={menu === id} title={label}>
        {icon}<span>{label}</span>
      </button>
      {menu === id && body()}
    </div>
  );
  const seg = <T extends string | number>(list: readonly T[], cur: T | null | undefined, pick: (v: T) => void, label: (v: T) => ReactNode, title?: (v: T) => string) => (
    <div className="mm-seg">
      {list.map((v) => (
        <button key={String(v)} className={cur === v ? "on" : ""} aria-pressed={cur === v} title={title?.(v)} onClick={() => pick(v)}>{label(v)}</button>
      ))}
    </div>
  );
  const dots = (cur: ShapeColor | null | undefined, pick: (c: ShapeColor) => void, paper = false, extra?: ReactNode) => (
    <div className="mm-palette">
      {extra}
      {SHAPE_COLORS.map((c) => (
        <button key={c} className={`mm-dot${cur === c ? " on" : ""}`} style={{ background: paper ? STICKY_HEX[c] : SHAPE_HEX[c] }} aria-label={t(`mm.colors.${c}`)} title={t(`mm.colors.${c}`)} onClick={() => pick(c)} />
      ))}
    </div>
  );

  type Styled = { fontFamily?: FontId | null; fontSize?: number | null; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; align?: string | null; valign?: string | null; textColor?: ShapeColor | null };
  /** Font, size and (for shapes) text style and colour. */
  const textMenu = (cur: Styled, ids: string[], defaultSize: number, full: boolean) => {
    const fontSize = cur.fontSize;
    return (
      <div className="mm-menu mm-fontmenu">
        <div className="mm-fonts">
          {FONTS.map((f) => (
            <button key={f} className={(cur.fontFamily ?? "sans") === f ? "on" : ""} style={{ fontFamily: FONT_CSS[f] }} onClick={() => void changeMany(ids, { fontFamily: f === "sans" ? null : f })}>
              {t(`mm.fonts.${f}`)}
            </button>
          ))}
        </div>
        <div className="mm-size">
          <button className="mm-icon" aria-label={t("mm.smaller")} onClick={() => void changeMany(ids, { fontSize: clampFont((fontSize ?? defaultSize) - 2) })}><Icon name="minus" size={18} /></button>
          <span className="mm-size-v">{fontSize ?? defaultSize}</span>
          <button className="mm-icon" aria-label={t("mm.bigger")} onClick={() => void changeMany(ids, { fontSize: clampFont((fontSize ?? defaultSize) + 2) })}><Icon name="plus" size={18} /></button>
        </div>
        <div className="mm-size-presets">
          {FONT_SIZES.map((s) => (
            <button key={s} className={(fontSize ?? defaultSize) === s ? "on" : ""} onClick={() => void changeMany(ids, { fontSize: s })}>{s}</button>
          ))}
          <button className={fontSize == null ? "on" : ""} onClick={() => void changeMany(ids, { fontSize: null })}>{t("mm.auto")}</button>
        </div>
        {full && (
          <>
            <div className="mm-seg">
              {(["bold", "italic", "underline", "strike"] as const).map((k) => (
                <button key={k} className={cur[k] ? "on" : ""} aria-pressed={!!cur[k]} title={t(`mm.style.${k}`)} onClick={() => void changeMany(ids, { [k]: !cur[k] })}><Icon name={k} size={18} /></button>
              ))}
            </div>
            <div className="mm-seg-row">
              {seg(ALIGNS, cur.align as never, (v) => void changeMany(ids, { align: v }), (v) => <Icon name={v === "left" ? "textLeft" : v === "center" ? "textCenter" : "textRight"} size={18} />, (v) => t(`mm.align.${v}`))}
              {seg(VALIGNS, cur.valign as never, (v) => void changeMany(ids, { valign: v }), (v) => <Icon name={v === "top" ? "alignTop" : v === "middle" ? "alignVCenter" : "alignBottom"} size={18} />, (v) => t(`mm.valign.${v}`))}
            </div>
            <div className="mm-menu-label">{t("mm.textColor")}</div>
            {dots(cur.textColor, (c) => void changeMany(ids, { textColor: c }), false, (
              <button className={`mm-dot auto${cur.textColor == null ? " on" : ""}`} title={t("mm.auto")} aria-label={t("mm.auto")} onClick={() => void changeMany(ids, { textColor: null })}>A</button>
            ))}
          </>
        )}
      </div>
    );
  };
  const nodeDefaultSize = (p?: Placed) => (p?.depth === 0 ? 18 : p?.depth === 1 ? 15 : 14);

  const openCount = comments.filter((c) => !c.resolved && parseThread(c.thread).length).length;
  const when = (at: number) => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(at));
  const commentList = () => {
    const list = comments.filter((c) => parseThread(c.thread).length && (showResolved || !c.resolved));
    return (
      <div className="mm-menu mm-cmtlist" role="menu">
        <div className="mm-cmtlist-head">
          <strong>{t("mm.cmt.list")}</strong>
          <label><input type="checkbox" checked={showCmts} onChange={toggleShowCmts} />{t("mm.cmt.showPins")}</label>
          <label><input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />{t("mm.cmt.showResolved")}</label>
        </div>
        {list.length ? list.map((c) => {
          const msgs = parseThread(c.thread);
          return (
            <button key={c.id} role="menuitem" className={c.resolved ? "resolved" : ""} onClick={() => openThread(c.id)}>
              <span className="mm-cmtlist-text">{msgs[0]!.text}</span>
              <span className="mm-cmtlist-meta">
                {when(msgs[msgs.length - 1]!.at)}
                {msgs.length > 1 && ` · ${t("mm.cmt.replies", { count: msgs.length - 1 })}`}
                {c.resolved && ` · ${t("mm.cmt.resolvedTag")}`}
              </span>
            </button>
          );
        }) : <div className="mm-cmtlist-empty">{t("mm.cmt.none")}</div>}
      </div>
    );
  };
  const commentPopover = (id: string) => {
    const c = itemById.get(id);
    if (c?.kind !== "shape" || c.shape !== "comment") return null;
    const p = pinAt(c);
    const el = canvasRef.current;
    const W = el?.clientWidth ?? 800, H = el?.clientHeight ?? 600;
    const sx = view.x + p.x * view.k, sy = view.y + p.y * view.k;
    const left = sx + 330 + 40 > W ? Math.max(8, sx - 330 - 16) : sx + 36;
    const top = Math.min(Math.max(8, sy - 60), Math.max(8, H - 380));
    return <CommentThread key={id} comment={c} style={{ left, top }} when={when}
      onChange={(msgs) => setThread(c, msgs)}
      onResolve={() => { void change(c.id, { resolved: !c.resolved }); if (!c.resolved && !showResolved) setOpenCmt(null); }}
      onDelete={() => { setOpenCmt(null); freshCmt.current = null; void removeMany([c.id]); setToast(t("mm.cmt.deleted")); }}
      onClose={closeComment} />;
  };

  const renderPin = (c: BoardShape) => {
    const open = openCmt === c.id;
    if (!open && (!showCmts || (c.resolved && !showResolved))) return null;
    const p = pinAt(c);
    const n = parseThread(c.thread).length;
    return (
      <div key={c.id} data-pin={c.id} className={`mm-pin${open ? " open" : ""}${c.resolved ? " resolved" : ""}`}
        style={{ left: p.x, top: p.y, transform: `scale(${1 / view.k})` }} title={c.resolved ? t("mm.cmt.resolvedTag") : t("mm.cmt.title")}>
        <span className="mm-pin-b">{c.resolved ? <Icon name="check" size={14} /> : n > 1 ? n : <Icon name="comment" size={14} />}</span>
      </div>
    );
  };

  const renderTable = (s: BoardShape, r: Rect, grips: boolean) => {
    const tb = tableLive?.id === s.id ? tableLive.t : tableOf(s);
    const cell = editing?.id === s.id ? editing.cell : undefined;
    let at = 0;
    return (
      <>
        <table className={`mm-table${tb.header ? " hdr" : ""}`} style={{ height: r.h }}>
          <colgroup>{tb.cols.map((w, i) => <col key={i} style={{ width: `${w * 100}%` }} />)}</colgroup>
          <tbody>
            {tb.rows.map((row, ri) => (
              <tr key={ri}>
                {row.map((text, ci) => {
                  const ed = cell?.[0] === ri && cell[1] === ci;
                  return (
                    <td key={ci} data-cell={`${ri},${ci}`} className={ed ? "mm-editing" : undefined}>
                      {ed ? editable(s.id, "") : <div className="mm-text">{text}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {grips && tb.cols.slice(0, -1).map((w, i) => {
          at += w;
          return <span key={i} className="mm-colgrip" data-colresize={i} data-for={s.id} style={{ left: `${at * 100}%` }} title={t("mm.table.resizeCol")} />;
        })}
      </>
    );
  };

  const renderShape = (s: BoardShape) => {
    const r = shapeRect(s);
    const isEditing = editing?.id === s.id;
    const isSel = selSet.has(s.id);
    const single = selected === s.id;
    const geo = isGeo(s.shape);
    const fill = s.fill ?? (s.shape === "text" ? "none" : "tint");
    const strokeHex = s.stroke === "none" ? null : SHAPE_HEX[s.stroke ?? s.color];
    const sw = s.strokeWidth ?? (s.shape === "frame" ? 1.5 : 2);
    const inset = TEXT_INSET[s.shape];
    const shownH = grows(s.shape) ? Math.max(r.h, sizes.get(s.id)?.h ?? 0) : r.h;
    const rot = rotOf(s);
    const turning = live?.id === s.id && live.rot != null;
    const hex = SHAPE_HEX[s.color];
    const style: CSSProperties & Record<string, string | number> = {
      left: r.x - r.w / 2, top: r.y - r.h / 2, width: r.w, minHeight: r.h,
      "--c": hex, "--paper": STICKY_HEX[s.color],
      ...textStyle(s.fontFamily, s.fontSize),
      ...(s.bold ? { fontWeight: 700 } : {}),
      ...(s.italic ? { fontStyle: "italic" } : {}),
      ...(s.underline || s.strike ? { textDecoration: [s.underline && "underline", s.strike && "line-through"].filter(Boolean).join(" ") } : {}),
      ...(s.textColor ? { color: SHAPE_HEX[s.textColor] } : geo && fill === "solid" ? { color: INK_DARK } : {}),
      ...(s.align ? { textAlign: s.align, justifyContent: s.align === "left" ? "flex-start" : s.align === "right" ? "flex-end" : "center" } : {}),
      ...(s.valign ? { alignItems: s.valign === "top" ? "flex-start" : s.valign === "bottom" ? "flex-end" : "center" } : {}),
      ...(inset ? { padding: `${Math.round(inset[1] * r.h + 10)}px ${Math.round(inset[2] * r.w + 12)}px ${Math.round(inset[3] * r.h + 10)}px ${Math.round(inset[0] * r.w + 12)}px` } : {}),
    };
    if (!hasText(s.shape) && s.shape !== "table") style.height = r.h;
    if (rot) {
      style.transform = `rotate(${rot}deg)`;
      style.transformOrigin = `${r.w / 2}px ${r.h / 2}px`; // the stored centre, even when text makes it taller
    }
    if (s.shape === "frame") {
      style.background = fill === "none" ? "transparent" : fill === "solid" ? tint(hex, 35) : undefined!;
      if (s.stroke != null || s.strokeStyle || s.strokeWidth) style.border = strokeHex ? `${sw}px ${s.strokeStyle ?? "solid"} ${tint(strokeHex, 60)}` : "none";
      if (!style.background) delete style.background;
    } else if (s.shape === "text") {
      if (s.fill && s.fill !== "none") style.background = s.fill === "solid" ? hex : tint(hex);
      if (s.stroke && s.stroke !== "none") style.border = `${sw}px ${s.strokeStyle ?? "solid"} ${strokeHex}`;
    }
    const cls = [
      "mm-shape", `sh-${s.shape}`, geo ? "geo" : "", isSel ? "selected" : "", isEditing && s.shape !== "table" ? "mm-editing" : "",
      linkTarget === s.id ? "link-target" : "", s.locked ? "locked" : "", searchHit === s.id ? "found" : "",
    ].filter(Boolean).join(" ");
    const ink = s.shape === "ink" ? inkPath(decodeInk(s.points, r.w, r.h)) : "";
    const hitAttr = s.shape === "frame" || s.shape === "ink" ? {} : { "data-shape": s.id };
    return (
      <div key={s.id} {...hitAttr} ref={regEl(s.id)} className={cls} style={style}>
        {geo && (
          <svg className="mm-geo" viewBox={`0 0 ${r.w} ${shownH}`} preserveAspectRatio="none" aria-hidden="true">
            <path
              d={shapePath(s.shape, r.w, shownH)}
              style={{ fill: fill === "none" ? "transparent" : fill === "solid" ? hex : tint(hex) }}
              stroke={strokeHex ?? "none"} strokeWidth={sw} strokeDasharray={dashOf(s.strokeStyle, sw)} strokeLinecap="round" strokeLinejoin="round"
            />
          </svg>
        )}
        {s.shape === "frame" && (
          <div className="mm-frame-title" data-frame={s.id} style={{ fontSize: 14 / Math.max(view.k, 0.2), ...textStyle(s.fontFamily, null) }}>
            {isEditing ? editable(s.id, t("mm.frame")) : <div className="mm-text">{s.text || t("mm.frame")}</div>}
          </div>
        )}
        {s.shape === "image" && (s.src ? <img src={s.src} alt="" draggable={false} /> : <div className="mm-img-missing"><Icon name="image" size={28} /></div>)}
        {s.shape === "ink" && (
          <svg className="mm-ink" viewBox={`0 0 ${r.w} ${r.h}`} preserveAspectRatio="none" aria-hidden="true">
            <path className="mm-ink-hit" data-shape={s.id} d={ink} strokeWidth={Math.max(sw + 12, 16)} />
            <path d={ink} stroke={hex} strokeWidth={sw} opacity={s.brush === "marker" ? 0.45 : 1} />
          </svg>
        )}
        {s.shape === "stamp" && <span className="mm-stamp" style={{ fontSize: Math.min(r.w, r.h) * 0.78 }}>{s.text}</span>}
        {s.shape === "table" && renderTable(s, r, single && !isEditing && !s.locked && present == null)}
        {hasText(s.shape) && s.shape !== "frame" && (isEditing ? editable(s.id, t(s.shape === "sticky" ? "mm.stickyPlaceholder" : "mm.shapePlaceholder")) : <div className="mm-text">{s.text}</div>)}
        {s.url && !isEditing && (
          <a className="mm-url" href={s.url} target="_blank" rel="noopener noreferrer" title={s.url} onClick={(e) => e.stopPropagation()}><Icon name="link" size={14} /></a>
        )}
        {turning && <span className="mm-angle" style={{ transform: `rotate(${-rot}deg)` }}>{Math.round(rot)}°</span>}
        {s.locked && isSel && <span className="mm-lockbadge" aria-label={t("mm.locked")}><Icon name="lock" size={13} /></span>}
        {single && !isEditing && !group && !s.locked && present == null && (
          <>
            {(["nw", "ne", "sw", "se"] as const).map((h) => <span key={h} className={`mm-handle ${h}`} data-handle={h} data-for={s.id} />)}
            {canRotate(s.shape) && <span className="mm-rotate" data-rotate={s.id} title={t("mm.rotateHint")}><Icon name="rotate" size={13} /></span>}
            {s.shape !== "frame" && s.shape !== "ink" &&
              (["n", "e", "s", "w"] as const).map((d) => <span key={d} className={`mm-connect ${d}`} data-connect={s.id} data-dir={d} title={t("mm.connect")} />)}
          </>
        )}
      </div>
    );
  };

  // ---------- toolbars ----------
  const fillsFor = (kind: ShapeKind) => isGeo(kind) || kind === "frame" || kind === "text";
  const bordersFor = (kind: ShapeKind) => isGeo(kind) || kind === "frame" || kind === "text";
  const borderMenu = (ids: string[], cur: { stroke?: ShapeColor | "none" | null; strokeStyle?: string | null; strokeWidth?: number | null }, def: number) => (
    <div className="mm-menu mm-stack">
      {dots(cur.stroke === "none" ? null : cur.stroke, (c) => void changeMany(ids, { stroke: c }), false, (
        <button className={`mm-dot none${cur.stroke === "none" ? " on" : ""}`} title={t("mm.noBorder")} aria-label={t("mm.noBorder")} onClick={() => void changeMany(ids, { stroke: "none" })} />
      ))}
      {seg(STROKE_STYLES, cur.strokeStyle ?? "solid", (v) => void changeMany(ids, { strokeStyle: v === "solid" ? null : v }), (v) => <span className={`mm-linesample ${v}`} />, (v) => t(`mm.strokeStyle.${v}`))}
      {seg(WIDTHS, cur.strokeWidth ?? def, (v) => void changeMany(ids, { strokeWidth: v }), (v) => <span className="mm-widthsample" style={{ height: v }} />, (v) => `${v}px`)}
    </div>
  );
  const colorMenu = (ids: string[], cur: ShapeColor | null, paper: boolean, fills: boolean, curFill?: string | null) => (
    <div className="mm-menu mm-stack">
      {dots(cur, (c) => void changeMany(ids, (r) => (r.kind === "shape" || r.kind === "link" ? { color: c } : null)), paper)}
      {fills && seg(FILLS, curFill ?? "tint", (v) => void changeMany(ids, { fill: v === "tint" ? null : v }), (v) => t(`mm.fill.${v}`))}
    </div>
  );
  const moreMenu = (s: BoardShape) => (
    <div className="mm-menu" role="menu">
      <form
        className="mm-urlform"
        onSubmit={(e) => {
          e.preventDefault();
          const raw = urlDraft.trim();
          const url = raw ? safeUrl(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`) : null;
          if (raw && !url) return setToast(t("mm.badUrl"));
          void change(s.id, { url });
          setMenu(null);
        }}
      >
        <Icon name="link" size={16} />
        <input value={urlDraft} onChange={(e) => setUrlDraft(e.target.value)} placeholder={t("mm.urlPlaceholder")} aria-label={t("mm.addLink")} onKeyDown={(e) => e.stopPropagation()} />
        <button type="submit" className="mm-mini">{t("mm.save")}</button>
      </form>
      <button role="menuitem" onClick={() => (toFront([s.id]), setMenu(null))}><Icon name="front" size={18} />{t("mm.front")}<kbd>⌘]</kbd></button>
      <button role="menuitem" onClick={() => (toBack([s.id]), setMenu(null))}><Icon name="back" size={18} />{t("mm.back2")}<kbd>⌘[</kbd></button>
      <button role="menuitem" onClick={() => (duplicateMany([s.id]), setMenu(null))}><Icon name="copy" size={18} />{t("mm.duplicate")}<kbd>⌘D</kbd></button>
      {canRotate(s.shape) && <button role="menuitem" onClick={() => turnBy([s.id], 90)}><Icon name="rotate" size={18} />{t("mm.rotate90")}<kbd>⇧⌘R</kbd></button>}
      {!!s.rotation && <button role="menuitem" onClick={() => (turnBy([s.id], null), setMenu(null))}><Icon name="straighten" size={18} />{t("mm.straighten")}</button>}
      <button role="menuitem" onClick={() => (copySel(), setMenu(null))}><Icon name="paste" size={18} />{t("mm.copy")}<kbd>⌘C</kbd></button>
      {s.groupId && <button role="menuitem" onClick={() => (ungroupSel(), setMenu(null))}><Icon name="ungroup" size={18} />{t("mm.ungroup")}<kbd>⇧⌘G</kbd></button>}
    </div>
  );

  const turnBy = (ids: string[], d: number | null) =>
    void changeMany(ids.filter((id) => { const x = shapeOf(id); return x && canRotate(x.shape) && !x.locked; }), (r) => ({ rotation: d == null ? null : normDeg(Number(r.rotation ?? 0) + d) || null }));
  const tableMenu = (s: BoardShape) => {
    const tb = tableOf(s);
    const c = lastCell.current?.id === s.id ? lastCell.current : { r: tb.rows.length - 1, c: tb.cols.length - 1 };
    const r = Math.min(c.r, tb.rows.length - 1), col = Math.min(c.c, tb.cols.length - 1);
    const put = (next: Table, cell?: { r: number; c: number }) => {
      if (cell) lastCell.current = { id: s.id, ...cell };
      void change(s.id, { cells: encodeTable(next) });
    };
    return (
      <div className="mm-menu mm-tablemenu" role="menu">
        <div className="mm-menu-label">{t("mm.table.at", { row: r + 1, col: col + 1 })}</div>
        <button role="menuitem" onClick={() => put(addRow(tb, r), { r: r + 1, c: col })}><Icon name="rowAbove" size={18} />{t("mm.table.rowAbove")}</button>
        <button role="menuitem" onClick={() => put(addRow(tb, r + 1))}><Icon name="rowBelow" size={18} />{t("mm.table.rowBelow")}</button>
        <button role="menuitem" onClick={() => put(addCol(tb, col), { r, c: col + 1 })}><Icon name="colLeft" size={18} />{t("mm.table.colLeft")}</button>
        <button role="menuitem" onClick={() => put(addCol(tb, col + 1))}><Icon name="colRight" size={18} />{t("mm.table.colRight")}</button>
        <div className="mm-menu-sep" />
        <button role="menuitem" disabled={tb.rows.length < 2} onClick={() => put(removeRow(tb, r), { r: Math.max(0, r - 1), c: col })}><Icon name="trash" size={18} />{t("mm.table.deleteRow")}</button>
        <button role="menuitem" disabled={tb.cols.length < 2} onClick={() => put(removeCol(tb, col), { r, c: Math.max(0, col - 1) })}><Icon name="trash" size={18} />{t("mm.table.deleteCol")}</button>
        <div className="mm-menu-sep" />
        <button role="menuitem" aria-checked={tb.header} onClick={() => put({ ...tb, header: !tb.header })}><Icon name={tb.header ? "check" : "table"} size={18} />{t("mm.table.header")}</button>
        <button role="menuitem" onClick={() => put({ ...tb, cols: tb.cols.map(() => 1 / tb.cols.length) })}><Icon name="distH" size={18} />{t("mm.table.evenCols")}</button>
      </div>
    );
  };

  const shapeBar = (s: BoardShape) => {
    const ids = [s.id];
    const text = hasText(s.shape);
    if (s.locked) {
      return (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.shapeTools")}>
          <span className="mm-count"><Icon name="lock" size={16} /> {t("mm.locked")}</span>
          <button className="mm-tool" onClick={() => toggleLock(ids)}><Icon name="unlock" /><span>{t("mm.unlock")}</span></button>
          <button className="mm-tool" onClick={() => duplicateMany(ids)}><Icon name="copy" /><span>{t("mm.duplicate")}</span></button>
        </div>
      );
    }
    return (
      <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.shapeTools")}>
        {text && <button className="mm-tool" onClick={() => startEdit(s.id)} title={`${t("mm.edit")} (Enter)`}><Icon name="edit" /><span>{s.shape === "frame" ? t("mm.rename") : t("mm.edit")}</span></button>}
        {s.shape === "stamp"
          ? menuBtn("stamp-pick", <span className="mm-stamp-btn">{s.text}</span>, t("mm.stamp"), () => (
              <div className="mm-menu mm-stamps">{STAMPS.map((c) => <button key={c} onClick={() => void change(s.id, { text: c })}>{c}</button>)}</div>
            ))
          : s.shape !== "image" &&
            menuBtn("palette", <span className="mm-swatch" style={{ background: s.shape === "sticky" ? STICKY_HEX[s.color] : SHAPE_HEX[s.color] }} />, t("mm.color"), () => colorMenu(ids, s.color, s.shape === "sticky", fillsFor(s.shape), s.fill))}
        {bordersFor(s.shape) && menuBtn("border", <Icon name="border" />, t("mm.border"), () => borderMenu(ids, s, s.shape === "frame" ? 1.5 : 2), "hide-xs")}
        {s.shape === "ink" && menuBtn("width", <Icon name="pen" />, t("mm.thickness"), () => (
          <div className="mm-menu mm-stack">{seg(PEN_WIDTHS, s.strokeWidth ?? 4, (v) => void change(s.id, { strokeWidth: s.brush === "marker" ? v * 3 : v }), (v) => <span className="mm-widthsample" style={{ height: Math.min(v, 12) }} />, (v) => `${v}px`)}</div>
        ))}
        {s.shape === "table" && menuBtn("table", <Icon name="table" />, t("mm.table.menu"), () => tableMenu(s))}
        {(text || s.shape === "table") && menuBtn("font", <Icon name="font" />, t("mm.text"), () => textMenu(s, ids, s.shape === "text" ? 18 : s.shape === "sticky" ? 17 : s.shape === "frame" ? 14 : s.shape === "table" ? 15 : 16, s.shape !== "frame"))}
        {s.shape !== "frame" && s.shape !== "ink" && <button className="mm-tool hide-xs" onClick={(e) => beginLink(s.id, local(e))} title={t("mm.connect")}><Icon name="arrow" /><span>{t("mm.arrow")}</span></button>}
        <button className="mm-tool hide-xs" onClick={() => toggleLock(ids)} title={`${t("mm.lock")} (⇧⌘L)`}><Icon name="lock" /><span>{t("mm.lock")}</span></button>
        {menuBtn("more", <Icon name="more" />, t("mm.more"), () => moreMenu(s))}
        <button className="mm-tool danger" onClick={() => void remove(s.id)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
      </div>
    );
  };

  const linkBar = (l: BoardLink) => (
    <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.arrowTools")}>
      <button className="mm-tool" onClick={() => startEdit(l.id)}><Icon name="text" /><span>{t("mm.label")}</span></button>
      {menuBtn("palette", <span className="mm-swatch" style={{ background: l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT }} />, t("mm.color"), () => (
        <div className="mm-menu mm-stack">{dots(l.color, (c) => void change(l.id, { color: c }))}</div>
      ))}
      {menuBtn("line", <Icon name={l.route === "elbow" ? "routeElbow" : l.route === "curved" ? "routeCurved" : "routeStraight"} />, t("mm.line"), () => (
        <div className="mm-menu mm-stack">
          {seg(ROUTES, l.route ?? "straight", (v) => ((lastRoute.current = v), void change(l.id, { route: v })), (v) => <Icon name={v === "elbow" ? "routeElbow" : v === "curved" ? "routeCurved" : "routeStraight"} size={18} />, (v) => t(`mm.route.${v}`))}
          {seg([1, 2, 3, 4, 6] as const, l.width ?? 2, (v) => void change(l.id, { width: v }), (v) => <span className="mm-widthsample" style={{ height: v }} />, (v) => `${v}px`)}
          {seg([false, true].map(String), String(l.dashed), (v) => void change(l.id, { dashed: v === "true" }), (v) => <span className={`mm-linesample ${v === "true" ? "dashed" : "solid"}`} />, (v) => t(v === "true" ? "mm.dashed" : "mm.solid"))}
        </div>
      ))}
      {menuBtn("ends", <span className="mm-arrowstyle">{({ end: "→", both: "↔", start: "←", none: "—" } as Record<ArrowStyle, string>)[l.arrow]}</span>, t("mm.arrowEnds"), () => (
        <div className="mm-menu mm-stack">
          {seg(ARROWS, l.arrow, (v) => void change(l.id, { arrow: v }), (v) => <span className="mm-arrowstyle">{({ end: "→", both: "↔", start: "←", none: "—" } as Record<ArrowStyle, string>)[v]}</span>, (v) => t(`mm.ends.${v}`))}
        </div>
      ))}
      <button className="mm-tool danger" onClick={() => void remove(l.id)}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
    </div>
  );

  const multiBar = () => {
    const shapeIds = selection.filter((id) => shapeOf(id) && !isLocked(id));
    const colourIds = selection.filter((id) => itemById.has(id) && !isLocked(id));
    const textIds = selection.filter((id) => byId.has(id) || (shapeOf(id) && hasText(shapeOf(id)!.shape) && !isLocked(id)));
    const first = (byId.get(textIds[0] ?? "") ?? itemById.get(textIds[0] ?? "")) as Styled | undefined;
    const grouped = selection.some((id) => shapeOf(id)?.groupId);
    const oneGroup = grouped && new Set(selection.map((id) => shapeOf(id)?.groupId ?? id)).size === 1;
    return (
      <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.selectionTools")}>
        <span className="mm-count">{t("mm.selectedCount", { count: selection.length })}</span>
        {colourIds.length > 0 && menuBtn("palette", <Icon name="palette" />, t("mm.color"), () => colorMenu(colourIds, null, false, colourIds.some((id) => fillsFor(shapeOf(id)?.shape ?? "sticky"))))}
        {textIds.length > 0 && menuBtn("font", <Icon name="font" />, t("mm.text"), () => textMenu(first ?? {}, textIds, 16, textIds.every((id) => shapeOf(id))))}
        {shapeIds.length > 1 && menuBtn("align", <Icon name="alignLeft" />, t("mm.arrange"), () => (
          <div className="mm-menu mm-stack">
            <div className="mm-seg">
              {(["left", "hcenter", "right", "top", "vcenter", "bottom"] as const).map((m) => (
                <button key={m} title={t(`mm.alignTo.${m}`)} aria-label={t(`mm.alignTo.${m}`)} onClick={() => arrange(m)}>
                  <Icon name={({ left: "alignLeft", hcenter: "alignHCenter", right: "alignRight", top: "alignTop", vcenter: "alignVCenter", bottom: "alignBottom" } as const)[m]} size={18} />
                </button>
              ))}
            </div>
            <div className="mm-seg">
              <button disabled={shapeIds.length < 3} title={t("mm.distH")} onClick={() => arrange("dh")}><Icon name="distH" size={18} /> {t("mm.distH")}</button>
              <button disabled={shapeIds.length < 3} title={t("mm.distV")} onClick={() => arrange("dv")}><Icon name="distV" size={18} /> {t("mm.distV")}</button>
            </div>
            <div className="mm-seg">
              <button onClick={() => toFront(shapeIds)}><Icon name="front" size={18} /> {t("mm.front")}</button>
              <button onClick={() => toBack(shapeIds)}><Icon name="back" size={18} /> {t("mm.back2")}</button>
            </div>
          </div>
        ))}
        {shapeIds.length > 1 && (oneGroup
          ? <button className="mm-tool" onClick={ungroupSel} title={`${t("mm.ungroup")} (⇧⌘G)`}><Icon name="ungroup" /><span>{t("mm.ungroup")}</span></button>
          : <button className="mm-tool" onClick={groupSel} title={`${t("mm.group")} (⌘G)`}><Icon name="group" /><span>{t("mm.group")}</span></button>)}
        {selection.some((id) => shapeOf(id)) && <button className="mm-tool hide-xs" onClick={() => toggleLock(selection)} title={`${t("mm.lock")} (⇧⌘L)`}><Icon name="lock" /><span>{t("mm.lock")}</span></button>}
        {shapeIds.length > 0 && <button className="mm-tool hide-xs" onClick={() => duplicateMany(selection)} title={`${t("mm.duplicate")} (⌘D)`}><Icon name="copy" /><span>{t("mm.duplicate")}</span></button>}
        <button className="mm-tool danger" onClick={() => void removeMany(selection)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
      </div>
    );
  };

  // ---------- minimap ----------
  const minimap = () => {
    const el = canvasRef.current;
    if (!el) return null;
    const vp = { minX: -view.x / view.k, minY: -view.y / view.k, maxX: (el.clientWidth - view.x) / view.k, maxY: (el.clientHeight - view.y) / view.k };
    const cb = contentBounds();
    const b = Number.isFinite(cb.minX)
      ? { minX: Math.min(cb.minX, vp.minX), minY: Math.min(cb.minY, vp.minY), maxX: Math.max(cb.maxX, vp.maxX), maxY: Math.max(cb.maxY, vp.maxY) }
      : vp;
    const W = 200, H = 130;
    const s = Math.min(W / Math.max(1, b.maxX - b.minX), H / Math.max(1, b.maxY - b.minY));
    const ox = (W - (b.maxX - b.minX) * s) / 2 - b.minX * s, oy = (H - (b.maxY - b.minY) * s) / 2 - b.minY * s;
    const go = (e: ReactPointerEvent<SVGSVGElement>) => {
      const r = e.currentTarget.getBoundingClientRect();
      const mx = (e.clientX - r.left - ox) / s, my = (e.clientY - r.top - oy) / s;
      setView((v) => ({ ...v, x: el.clientWidth / 2 - v.k * mx, y: el.clientHeight / 2 - v.k * my }));
    };
    return (
      <div className="mm-ui mm-minimap">
        <svg
          width={W} height={H} role="img" aria-label={t("mm.minimap")}
          onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), go(e))}
          onPointerMove={(e) => e.buttons && go(e)}
        >
          {shapes.map((x) => (
            <rect key={x.id} x={ox + (x.x - x.w / 2) * s} y={oy + (x.y - x.h / 2) * s} width={Math.max(1, x.w * s)} height={Math.max(1, x.h * s)}
              fill={x.shape === "frame" ? "none" : x.shape === "sticky" ? STICKY_HEX[x.color] : SHAPE_HEX[x.color]} fillOpacity={x.shape === "sticky" ? 0.9 : 0.5}
              stroke={x.shape === "frame" ? "rgba(148,163,184,0.6)" : "none"} rx={1} />
          ))}
          {[...layout.placed.values()].map((p) => (
            <rect key={p.id} x={ox + (p.x - p.w / 2) * s} y={oy + (p.y - p.h / 2) * s} width={Math.max(1, p.w * s)} height={Math.max(1, p.h * s)} fill={p.depth === 0 ? "#f97316" : MIND_HEX[p.color]} fillOpacity={0.7} rx={1} />
          ))}
          <rect className="mm-minimap-vp" x={ox + vp.minX * s} y={oy + vp.minY * s} width={(vp.maxX - vp.minX) * s} height={(vp.maxY - vp.minY) * s} rx={3} />
        </svg>
      </div>
    );
  };

  const exportPng = async () => {
    setMenu(null);
    const order = [...frames, ...shapes.filter((s) => s.shape !== "frame")];
    const scene: Scene = {
      shapes: order.map((s) => ({ s, h: grows(s.shape) ? Math.max(s.h, sizes.get(s.id)?.h ?? 0) : s.h })),
      links: drawn.map(({ l, path }) => ({ path, color: l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT, width: l.width ?? 2, dashed: l.dashed, arrow: l.arrow, text: l.text })),
      edges: layout.edges.flatMap((ed) => {
        const a = layout.placed.get(ed.from), b = layout.placed.get(ed.to);
        return a && b ? [{ d: edgePath(a, b), color: MIND_HEX[ed.color], width: a.depth === 0 ? 3 : 2 }] : [];
      }),
      nodes: [...layout.placed.values()].map((p) => {
        const n = byId.get(p.id);
        return { x: p.x, y: p.y, w: p.w, h: p.h, text: n?.text ?? "", depth: p.depth, color: MIND_HEX[p.color], fontFamily: n?.fontFamily ?? null, fontSize: n?.fontSize ?? null };
      }),
      bounds: contentBounds(),
    };
    setToast(t("mm.exporting"));
    const blob = await renderScenePng(scene).catch(() => null);
    if (!blob) return setToast(t("mm.exportFailed"));
    download(`${fileName()}.png`, "image/png", blob);
    setToast(null);
  };

  const editorCls = ["mm-editor", present != null ? "presenting" : ""].filter(Boolean).join(" ");
  const canvasCls = [
    "mm-canvas", drag ? "dragging" : "", gridOn ? "" : "no-grid",
    tool === "hand" || spaceHeld || present != null ? "panning" : tool === "pen" ? "drawing" : tool === "eraser" ? "erasing" : tool !== "select" || linkDraft ? "placing" : "",
  ].filter(Boolean).join(" ");

  return (
    <div ref={editorRef} className={editorCls} onKeyDown={(e) => e.key === "Escape" && (menu || ctxMenu) && (setMenu(null), setCtxMenu(null), canvasRef.current?.focus())}>
      <div
        ref={canvasRef}
        className={canvasCls}
        tabIndex={0}
        aria-label={t("mm.canvas")}
        onKeyDown={onKey}
        onKeyUp={(e) => {
          if (e.key !== " ") return;
          const quick = space.current.held && !space.current.used;
          space.current = { held: false, used: false };
          setSpaceHeld(false);
          if (quick && !editing && selected && byId.has(selected)) void toggleCollapse(selected); // a tap of Space collapses
        }}
        onBlur={() => {
          space.current = { held: false, used: false };
          setSpaceHeld(false);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => (lastPointer.current = null)}
        onContextMenu={onContextMenu}
        onDragOver={(e) => {
          if ([...e.dataTransfer.items].some((i) => i.type.startsWith("image/"))) e.preventDefault();
        }}
        onDrop={(e) => {
          const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
          if (!files.length) return;
          e.preventDefault();
          const p = local(e);
          void addImages(files, toMap(p.x, p.y));
        }}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k}px ${24 * view.k}px` }}
      >
        <div className="mm-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <div className="mm-frames">{frames.map(renderShape)}</div>

          <svg className="mm-edges" width="1" height="1" aria-hidden="true">
            {layout.edges.map((ed) => {
              const a = layout.placed.get(ed.from), b = layout.placed.get(ed.to);
              if (!a || !b || !sizes.has(ed.to)) return null;
              return (
                <path key={ed.to} d={edgePath(a, b)} stroke={MIND_HEX[ed.color]} strokeWidth={a.depth === 0 ? 3 : 2} className={dragged?.has(ed.to) ? "ghosted" : undefined} />
              );
            })}
          </svg>

          {shapes.filter((s) => s.shape !== "frame").map(renderShape)}
          {present == null && comments.map(renderPin)}

          {svgBox && (
            <svg className="mm-links" style={{ left: svgBox.x, top: svgBox.y }} width={svgBox.w} height={svgBox.h} aria-hidden="true">
              <g transform={`translate(${-svgBox.x} ${-svgBox.y})`}>
                {drawn.map(({ l, path }) => {
                  const c = l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT;
                  const isSel = selSet.has(l.id);
                  const w = l.width ?? 2;
                  const head = 10 + w * 1.5;
                  return (
                    <g key={l.id} className={isSel ? "selected" : undefined}>
                      <path className="mm-link-line" d={path.d} stroke={c} strokeWidth={isSel ? w + 1 : w} strokeDasharray={l.dashed ? `${4 + w * 2} ${3 + w * 2}` : undefined} />
                      {(l.arrow === "end" || l.arrow === "both") && <polygon points={arrowHeadAt({ x: path.x2, y: path.y2 }, path.endDir, head)} fill={c} />}
                      {(l.arrow === "start" || l.arrow === "both") && <polygon points={arrowHeadAt({ x: path.x1, y: path.y1 }, path.startDir, head)} fill={c} />}
                      <path className="mm-link-hit" data-link={l.id} d={path.d} />
                    </g>
                  );
                })}
                {draft && (
                  <g className="mm-link-draft">
                    <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} />
                    <polygon points={arrowHead(draft.x1, draft.y1, draft.x2, draft.y2)} />
                  </g>
                )}
              </g>
            </svg>
          )}

          {drawn.map(({ l, path }) =>
            l.text || editing?.id === l.id ? (
              <div
                key={`lbl-${l.id}`}
                className={`mm-link-label${editing?.id === l.id ? " mm-editing" : ""}${selSet.has(l.id) ? " selected" : ""}`}
                style={{ left: path.mid.x, top: path.mid.y, ["--c" as string]: l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT }}
              >
                {editing?.id === l.id ? editable(l.id, t("mm.labelPlaceholder")) : <div className="mm-text" data-link={l.id}>{l.text}</div>}
              </div>
            ) : null,
          )}

          {nodes.map((n) => {
            const p = layout.placed.get(n.id);
            if (!p) return null;
            const isEditing = editing?.id === n.id;
            const drop = drag?.drop && "target" in drag.drop && drag.drop.target === n.id ? drag.drop.kind : null;
            const cls = [
              "mm-node",
              p.depth === 0 ? "root" : p.depth === 1 ? "main" : "leaf",
              selSet.has(n.id) ? "selected" : "",
              isEditing ? "mm-editing" : "",
              dragged?.has(n.id) ? "ghosted" : "",
              drop ? `drop-${drop}` : "",
              linkTarget === n.id ? "link-target" : "",
              searchHit === n.id ? "found" : "",
              !sizes.has(n.id) ? "unmeasured" : "",
            ].filter(Boolean).join(" ");
            return (
              <div
                key={n.id}
                data-node={n.id}
                ref={regEl(n.id)}
                className={cls}
                style={{ left: p.x - p.w / 2, top: p.y - p.h / 2, ["--c" as string]: MIND_HEX[p.color], ...textStyle(n.fontFamily, n.fontSize) }}
              >
                {isEditing ? editable(n.id, t("mm.placeholder")) : <div className="mm-text">{n.text || <span className="mm-empty">{t("mm.untitled")}</span>}</div>}
                {hasKids(n.id) && (n.collapsed || selected === n.id) && present == null && (
                  <button type="button" className={`mm-toggle ${p.dir === -1 ? "left" : "right"}${n.collapsed ? " closed" : ""}`} data-toggle={n.id} aria-label={n.collapsed ? t("mm.expand") : t("mm.collapse")}>
                    {n.collapsed ? p.childCount : "–"}
                  </button>
                )}
              </div>
            );
          })}

          {(stroke || guides.length > 0) && (
            <svg className="mm-overlay" width="1" height="1" aria-hidden="true">
              {stroke && (
                <path d={inkPath(stroke)} stroke={SHAPE_HEX[pen.color]} strokeWidth={pen.brush === "marker" ? pen.width * 3 : pen.width} opacity={pen.brush === "marker" ? 0.45 : 1} />
              )}
              {guides.map((g, i) =>
                g.axis === "x"
                  ? <line key={i} className="mm-guide" x1={g.at} x2={g.at} y1={g.from - 12} y2={g.to + 12} strokeWidth={1 / view.k} />
                  : <line key={i} className="mm-guide" y1={g.at} y2={g.at} x1={g.from - 12} x2={g.to + 12} strokeWidth={1 / view.k} />,
              )}
            </svg>
          )}
          {creating && (
            <div className={`mm-creating sh-${creating.kind}`} style={{ left: creating.x - creating.w / 2, top: creating.y - creating.h / 2, width: creating.w, height: creating.h }}>
              {isGeo(creating.kind) && (
                <svg viewBox={`0 0 ${creating.w} ${creating.h}`} preserveAspectRatio="none"><path d={shapePath(creating.kind, creating.w, creating.h)} /></svg>
              )}
            </div>
          )}
        </div>

        {marquee && (
          <div
            className="mm-marquee"
            style={{ left: Math.min(marquee.x1, marquee.x2), top: Math.min(marquee.y1, marquee.y2), width: Math.abs(marquee.x2 - marquee.x1), height: Math.abs(marquee.y2 - marquee.y1) }}
          />
        )}
        {drag && (
          <div className="mm-ghost" style={{ left: drag.x, top: drag.y }}>
            {byId.get(drag.id)?.text || t("mm.untitled")}
          </div>
        )}
      </div>

      <header className="mm-ui mm-top">
        <Link to="/maps" className="mm-icon" aria-label={t("mm.back")}><Icon name="chevronLeft" /></Link>
        {renaming != null ? (
          <input
            className="mm-title-input"
            ref={(el) => {
              if (el && document.activeElement !== el) {
                el.focus();
                el.select(); // typing replaces the old name
              }
            }}
            value={renaming}
            maxLength={200}
            aria-label={t("mm.rename")}
            onChange={(e) => setRenaming(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitRename();
              if (e.key === "Escape") setRenaming(null);
            }}
          />
        ) : (
          <button className="mm-title" title={t("mm.rename")} onClick={() => setRenaming(title)}>{title || t("mm.untitled")}</button>
        )}
        <span className="mm-sep" />
        <button className="mm-icon" onClick={() => void undo()} disabled={!history.current.past.length} aria-label={t("mm.undo")} title={`${t("mm.undo")} (⌘Z)`}><Icon name="undo" /></button>
        <button className="mm-icon" onClick={() => void redo()} disabled={!history.current.future.length} aria-label={t("mm.redo")} title={`${t("mm.redo")} (⇧⌘Z)`}><Icon name="redo" /></button>
        <span className="mm-sep" />
        <button className="mm-icon" onClick={() => zoomAt(1 / 1.2)} aria-label={t("mm.zoomOut")}><Icon name="minus" /></button>
        <button className="mm-zoom" onClick={fit} title={t("mm.fit")}>{Math.round(view.k * 100)}%</button>
        <button className="mm-icon" onClick={() => zoomAt(1.2)} aria-label={t("mm.zoomIn")}><Icon name="plus" /></button>
        <button className="mm-icon hide-sm" onClick={fit} aria-label={t("mm.fit")} title={`${t("mm.fit")} (⇧1)`}><Icon name="fit" /></button>
        <span className="mm-sep" />
        <button className="mm-icon hide-sm" onClick={() => setSearch((s) => (s ? null : { q: "", i: 0 }))} aria-label={t("mm.searchBoard")} title={`${t("mm.searchBoard")} (⌘F)`} aria-pressed={!!search}><Icon name="search" /></button>
        <div className="mm-menu-wrap">
          <button className="mm-icon mm-cmt-btn" onClick={() => setMenu(menu === "comments" ? null : "comments")} aria-label={t("mm.cmt.list")} title={t("mm.cmt.list")} aria-expanded={menu === "comments"}>
            <Icon name="comment" />
            {openCount > 0 && <span className="mm-badge">{openCount > 99 ? "99+" : openCount}</span>}
          </button>
          {menu === "comments" && commentList()}
        </div>
        <div className="mm-menu-wrap">
          <button className="mm-icon" onClick={() => setMenu(menu === "frames" ? null : "frames")} aria-label={t("mm.frames")} title={t("mm.frames")} aria-expanded={menu === "frames"}><Icon name="present" /></button>
          {menu === "frames" && (
            <div className="mm-menu mm-framelist" role="menu">
              <button role="menuitem" className="mm-present-btn" disabled={!frameList.length} onClick={() => startPresent(0)}><Icon name="play" size={18} />{t("mm.present")}</button>
              {frameList.length ? frameList.map((f, i) => (
                <button key={f.id} role="menuitem" onClick={() => (zoomToBounds(frameBounds(f)), setSelected(f.id), setMenu(null))}>
                  <span className="mm-frame-n">{i + 1}</span>{f.text || t("mm.frame")}
                </button>
              )) : <p className="mm-menu-note">{t("mm.noFrames")}</p>}
            </div>
          )}
        </div>
        <div className="mm-menu-wrap">
          <button className="mm-icon" onClick={() => setMenu(menu === "export" ? null : "export")} aria-label={t("mm.export")} aria-expanded={menu === "export"}><Icon name="download" /></button>
          {menu === "export" && (
            <div className="mm-menu" role="menu">
              <button role="menuitem" onClick={() => void exportPng()}><Icon name="image" size={18} />{t("mm.exportPng")}</button>
              <button role="menuitem" onClick={exportMd}><Icon name="download" size={18} />{t("mm.exportMd")}</button>
              <button role="menuitem" onClick={() => void copyOutline()}><Icon name="copy" size={18} />{t("mm.copyOutline")}</button>
            </div>
          )}
        </div>
        <div className="mm-menu-wrap hide-sm">
          <button className="mm-icon" onClick={() => setMenu(menu === "view" ? null : "view")} aria-label={t("mm.viewMenu")} title={t("mm.viewMenu")} aria-expanded={menu === "view"}><Icon name="grid" /></button>
          {menu === "view" && (
            <div className="mm-menu" role="menu">
              <button role="menuitemcheckbox" aria-checked={gridOn} onClick={() => setGridOn((v) => (localStorage.setItem("kairos.mm.grid", v ? "0" : "1"), !v))}>
                <Icon name="grid" size={18} />{t("mm.showGrid")}<span className="mm-check">{gridOn ? "✓" : ""}</span>
              </button>
              <button role="menuitemcheckbox" aria-checked={miniOn} onClick={() => setMiniOn((v) => (localStorage.setItem("kairos.mm.minimap", v ? "0" : "1"), !v))}>
                <Icon name="minimap" size={18} />{t("mm.minimap")}<span className="mm-check">{miniOn ? "✓" : ""}</span>
              </button>
            </div>
          )}
        </div>
        <div className="mm-menu-wrap hide-sm">
          <button className="mm-icon" onClick={() => setMenu(menu === "help" ? null : "help")} aria-label={t("mm.shortcuts")} aria-expanded={menu === "help"}>?</button>
          {menu === "help" && (
            <div className="mm-menu mm-help">
              {(["tools", "tab", "enter", "type", "f2", "space", "del", "arrows", "drag", "shapes", "connect", "grow", "multi", "selectAll", "copy", "dup", "group", "lock", "rotate", "order", "snap", "pen", "frames", "table", "comment", "search", "pan", "undo", "zoom", "fit"] as const).map((k) => (
                <div key={k} className="mm-help-row"><kbd>{t(`mm.keys.${k}.k`)}</kbd><span>{t(`mm.keys.${k}.d`)}</span></div>
              ))}
            </div>
          )}
        </div>
      </header>

      {search && (
        <div className="mm-ui mm-searchbar" role="search">
          <Icon name="search" size={18} />
          <input
            autoFocus
            value={search.q}
            placeholder={t("mm.searchBoard")}
            aria-label={t("mm.searchBoard")}
            onChange={(e) => setSearch({ q: e.target.value, i: 0 })}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") stepSearch(e.shiftKey ? -1 : 1);
              if (e.key === "Escape") (setSearch(null), canvasRef.current?.focus());
            }}
          />
          <span className="mm-search-n">{search.q.trim() ? (matches.length ? `${(search.i % matches.length) + 1}/${matches.length}` : t("mm.noMatches")) : ""}</span>
          <button className="mm-icon" onClick={() => stepSearch(-1)} disabled={!matches.length} aria-label={t("mm.prevMatch")}><Icon name="chevronLeft" size={18} /></button>
          <button className="mm-icon" onClick={() => stepSearch(1)} disabled={!matches.length} aria-label={t("mm.nextMatch")}><Icon name="chevronRight" size={18} /></button>
          <button className="mm-icon" onClick={() => (setSearch(null), canvasRef.current?.focus())} aria-label={t("mm.close")}><Icon name="close" size={18} /></button>
        </div>
      )}

      <div className="mm-ui mm-tools" role="toolbar" aria-label={t("mm.tools")}>
        {(
          [
            ["select", "cursor", "V"], ["hand", "hand", "H"], ["topic", "maps", "M"], ["sticky", "sticky", "N"], ["text", "text", "T"],
          ] as [Tool, IconName, string][]
        ).map(([tl, icon, k]) => (
          <button key={tl} className={`mm-icon${tool === tl ? " on" : ""}`} aria-pressed={tool === tl} disabled={tl === "topic" && !!layout.rootId}
            aria-label={t(`mm.tool.${tl}`)} title={`${t(`mm.tool.${tl}`)} (${k})`} onClick={() => pickTool(tool === tl ? "select" : tl)}>
            <Icon name={icon} />
          </button>
        ))}
        <button className={`mm-icon${isGeo(tool as ShapeKind) ? " on" : ""}`} aria-expanded={menu === "shapes"} aria-label={t("mm.tool.shapes")} title={`${t("mm.tool.shapes")} (S)`}
          onClick={() => setMenu(menu === "shapes" ? null : "shapes")}>
          <Icon name={isGeo(tool as ShapeKind) ? SHAPE_ICON[tool as GeoShape] : "shapes"} />
        </button>
        {(
          [["link", "arrow", "L"], ["pen", "pen", "P"], ["frame", "frame", "F"], ["table", "table", "B"], ["comment", "comment", "C"]] as [Tool, IconName, string][]
        ).map(([tl, icon, k]) => (
          <button key={tl} className={`mm-icon${tool === tl || (tl === "pen" && tool === "eraser") ? " on" : ""}`} aria-pressed={tool === tl}
            aria-label={t(`mm.tool.${tl}`)} title={`${t(`mm.tool.${tl}`)} (${k})`} onClick={() => pickTool(tool === tl ? "select" : tl)}>
            <Icon name={icon} />
          </button>
        ))}
        <button className="mm-icon" aria-label={t("mm.tool.image")} title={`${t("mm.tool.image")} (I)`} onClick={() => fileRef.current?.click()}><Icon name="image" /></button>
        <button className={`mm-icon${tool === "stamp" ? " on" : ""}`} aria-expanded={menu === "stamps"} aria-label={t("mm.tool.stamp")} title={t("mm.tool.stamp")} onClick={() => setMenu(menu === "stamps" ? null : "stamps")}>
          {tool === "stamp" ? <span className="mm-stamp-btn">{stampChar}</span> : <Icon name="stamp" />}
        </button>
        <button className="mm-icon" aria-expanded={menu === "templates"} aria-label={t("mm.templates")} title={t("mm.templates")} onClick={() => setMenu(menu === "templates" ? null : "templates")}><Icon name="template" /></button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void addImages(files, viewCentre());
        }}
      />

      {menu === "shapes" && (
        <div className="mm-ui mm-flyout mm-shapegrid" role="menu" aria-label={t("mm.tool.shapes")}>
          {GEO_SHAPES.map((k) => (
            <button key={k} className={`mm-icon${tool === k ? " on" : ""}`} title={t(`mm.tool.${k}`)} aria-label={t(`mm.tool.${k}`)} onClick={() => (setShapeKind(k), pickTool(k))}>
              <Icon name={SHAPE_ICON[k]} />
            </button>
          ))}
        </div>
      )}
      {menu === "stamps" && (
        <div className="mm-ui mm-flyout mm-stamps" role="menu" aria-label={t("mm.tool.stamp")}>
          {STAMPS.map((c) => <button key={c} className={tool === "stamp" && stampChar === c ? "on" : ""} onClick={() => (setStampChar(c), pickTool("stamp"))}>{c}</button>)}
        </div>
      )}
      {menu === "templates" && (
        <div className="mm-ui mm-flyout mm-tpls" role="menu" aria-label={t("mm.templates")}>
          <div className="mm-menu-label">{t("mm.templates")}</div>
          {BOARD_TEMPLATES.map((n) => (
            <button key={n} role="menuitem" onClick={() => insertTemplate(n)}>
              <strong>{t(`mm.btpl.${n}.title`)}</strong><span>{t(`mm.btpl.${n}.desc`)}</span>
            </button>
          ))}
        </div>
      )}
      {(tool === "pen" || tool === "eraser") && !menu && (
        <div className="mm-ui mm-flyout mm-penbar" role="toolbar" aria-label={t("mm.tool.pen")}>
          <div className="mm-seg">
            <button className={tool === "pen" && pen.brush === "pen" ? "on" : ""} title={t("mm.brush.pen")} onClick={() => (setPen({ brush: "pen" }), setTool("pen"))}><Icon name="pen" size={18} /></button>
            <button className={tool === "pen" && pen.brush === "marker" ? "on" : ""} title={t("mm.brush.marker")} onClick={() => (setPen({ brush: "marker", color: pen.color === "white" ? "yellow" : pen.color }), setTool("pen"))}><Icon name="marker" size={18} /></button>
            <button className={tool === "eraser" ? "on" : ""} title={`${t("mm.tool.eraser")} (E)`} onClick={() => setTool("eraser")}><Icon name="eraser" size={18} /></button>
          </div>
          {dots(pen.color, (c) => (setPen({ color: c }), setTool("pen")))}
          {seg(PEN_WIDTHS, pen.width, (v) => (setPen({ width: v }), setTool("pen")), (v) => <span className="mm-widthsample" style={{ height: Math.min(v, 12), background: SHAPE_HEX[pen.color] }} />, (v) => `${v}px`)}
        </div>
      )}

      {(tool !== "select" || linkDraft) && !editing && tool !== "pen" && tool !== "eraser" && (
        <div className="mm-ui mm-hint" role="status">
          {linkDraft ? t("mm.linkHint") : tool === "link" ? t("mm.linkStart") : tool === "hand" ? t("mm.handHint") : tool === "stamp" ? t("mm.stampHint") : t("mm.placeHint", { shape: t(`mm.tool.${tool}`) })}
        </div>
      )}

      {selNode && selPlaced && !editing && !drag && !linkDraft && tool === "select" && present == null && (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.nodeTools")}>
          <button className="mm-tool" onClick={() => void addChild(selNode.id)} title={`${t("mm.addChild")} (Tab)`}><Icon name="addChild" /><span>{t("mm.addChild")}</span></button>
          {selNode.parentId != null && (
            <button className="mm-tool" onClick={() => void addSibling(selNode.id)} title={`${t("mm.addSibling")} (Enter)`}><Icon name="addSibling" /><span>{t("mm.addSibling")}</span></button>
          )}
          <button className="mm-tool" onClick={() => startEdit(selNode.id)} title={`${t("mm.edit")} (F2)`}><Icon name="edit" /><span>{t("mm.edit")}</span></button>
          {menuBtn("palette", <span className="mm-swatch" style={{ background: MIND_HEX[selPlaced.color] }} />, t("mm.color"), () => (
            <div className="mm-menu mm-palette">
              {selPlaced.depth >= 2 && <button className={`mm-dot auto${selNode.color == null ? " on" : ""}`} onClick={() => { void change(selNode.id, { color: null }); setMenu(null); }} title={t("mm.autoColor")} aria-label={t("mm.autoColor")}>A</button>}
              {MIND_COLORS.map((c) => (
                <button key={c} className={`mm-dot${selNode.color === c ? " on" : ""}`} style={{ background: MIND_HEX[c] }} aria-label={c} onClick={() => { void change(selNode.id, { color: c }); setMenu(null); }} />
              ))}
            </div>
          ))}
          {menuBtn("font", <Icon name="font" />, t("mm.font"), () => textMenu(selNode, [selNode.id], nodeDefaultSize(selPlaced), false))}
          <button className="mm-tool hide-xs" onClick={(e) => beginLink(selNode.id, local(e))} title={t("mm.connect")}><Icon name="arrow" /><span>{t("mm.arrow")}</span></button>
          {hasKids(selNode.id) && (
            <button className="mm-tool hide-xs" onClick={() => void toggleCollapse(selNode.id)} title={`${selNode.collapsed ? t("mm.expand") : t("mm.collapse")} (Space)`}>
              <Icon name={selNode.collapsed ? "expand" : "collapse"} /><span>{selNode.collapsed ? t("mm.expand") : t("mm.collapse")}</span>
            </button>
          )}
          {(selNode.parentId != null || !hasKids(selNode.id)) && (
            <button className="mm-tool danger" onClick={() => void remove(selNode.id)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
          )}
        </div>
      )}

      {selItem?.kind === "shape" && !editing && !live && !linkDraft && tool === "select" && present == null && !group && shapeBar(selItem)}
      {selItem?.kind === "link" && !editing && !linkDraft && tool === "select" && present == null && linkBar(selItem)}
      {selection.length > 1 && !editing && !linkDraft && tool === "select" && !group && !marquee && present == null && multiBar()}

      {openCmt && present == null && commentPopover(openCmt)}
      {ctxMenu && (
        <div className="mm-ui mm-menu mm-ctx" role="menu" style={{ left: Math.min(ctxMenu.x, (canvasRef.current?.clientWidth ?? 0) - 230), top: Math.min(ctxMenu.y, (canvasRef.current?.clientHeight ?? 0) - 330) }}>
          {selection.length > 0 ? (
            <>
              {selection.some((id) => shapeOf(id)) && (
                <>
                  <button role="menuitem" onClick={() => (copySel(true), setCtxMenu(null))}><Icon name="cut" size={18} />{t("mm.cut")}<kbd>⌘X</kbd></button>
                  <button role="menuitem" onClick={() => (copySel(), setCtxMenu(null))}><Icon name="copy" size={18} />{t("mm.copy")}<kbd>⌘C</kbd></button>
                </>
              )}
              {CLIP && <button role="menuitem" onClick={() => (pasteText(CLIP!, ctxMenu.at), setCtxMenu(null))}><Icon name="paste" size={18} />{t("mm.paste")}<kbd>⌘V</kbd></button>}
              {selection.some((id) => shapeOf(id)) && (
                <>
                  <button role="menuitem" onClick={() => (duplicateMany(selection), setCtxMenu(null))}><Icon name="copy" size={18} />{t("mm.duplicate")}<kbd>⌘D</kbd></button>
                  <div className="mm-menu-sep" />
                  <button role="menuitem" onClick={() => (toFront(selection), setCtxMenu(null))}><Icon name="front" size={18} />{t("mm.front")}<kbd>⌘]</kbd></button>
                  <button role="menuitem" onClick={() => (toBack(selection), setCtxMenu(null))}><Icon name="back" size={18} />{t("mm.back2")}<kbd>⌘[</kbd></button>
                  {selection.some((id) => { const x = shapeOf(id); return x && canRotate(x.shape); }) && (
                    <button role="menuitem" onClick={() => (turnBy(selection, 90), setCtxMenu(null))}><Icon name="rotate" size={18} />{t("mm.rotate90")}<kbd>⇧⌘R</kbd></button>
                  )}
                  {selection.some((id) => shapeOf(id)?.rotation) && (
                    <button role="menuitem" onClick={() => (turnBy(selection, null), setCtxMenu(null))}><Icon name="straighten" size={18} />{t("mm.straighten")}</button>
                  )}
                  {selection.filter((id) => shapeOf(id)).length > 1 && <button role="menuitem" onClick={() => (groupSel(), setCtxMenu(null))}><Icon name="group" size={18} />{t("mm.group")}<kbd>⌘G</kbd></button>}
                  {selection.some((id) => shapeOf(id)?.groupId) && <button role="menuitem" onClick={() => (ungroupSel(), setCtxMenu(null))}><Icon name="ungroup" size={18} />{t("mm.ungroup")}<kbd>⇧⌘G</kbd></button>}
                  <button role="menuitem" onClick={() => (toggleLock(selection), setCtxMenu(null))}>
                    <Icon name={selection.every(isLocked) ? "unlock" : "lock"} size={18} />{selection.every(isLocked) ? t("mm.unlock") : t("mm.lock")}<kbd>⇧⌘L</kbd>
                  </button>
                </>
              )}
              <div className="mm-menu-sep" />
              <button role="menuitem" className="danger" onClick={() => (void removeMany(selection), setCtxMenu(null))}><Icon name="trash" size={18} />{t("mm.delete")}<kbd>Del</kbd></button>
            </>
          ) : (
            <>
              {CLIP && <button role="menuitem" onClick={() => (pasteText(CLIP!, ctxMenu.at), setCtxMenu(null))}><Icon name="paste" size={18} />{t("mm.paste")}<kbd>⌘V</kbd></button>}
              <button role="menuitem" onClick={() => (addShape("sticky", ctxMenu.at), setCtxMenu(null))}><Icon name="sticky" size={18} />{t("mm.addStickyHere")}<kbd>N</kbd></button>
              <button role="menuitem" onClick={() => (addShape("text", ctxMenu.at), setCtxMenu(null))}><Icon name="text" size={18} />{t("mm.addTextHere")}<kbd>T</kbd></button>
              <button role="menuitem" onClick={() => (setSelection([...shapes.filter((x) => !x.locked).map((x) => x.id), ...layout.placed.keys()]), setCtxMenu(null))}><Icon name="cursor" size={18} />{t("mm.selectAll")}<kbd>⌘A</kbd></button>
              <button role="menuitem" onClick={() => (fit(), setCtxMenu(null))}><Icon name="fit" size={18} />{t("mm.fit")}<kbd>⇧1</kbd></button>
            </>
          )}
        </div>
      )}

      {miniOn && present == null && minimap()}

      {present != null && (
        <div className="mm-ui mm-present" role="toolbar" aria-label={t("mm.present")}>
          <button className="mm-icon" onClick={() => setPresent((i) => Math.max(0, (i ?? 0) - 1))} disabled={present === 0} aria-label={t("mm.prevFrame")}><Icon name="chevronLeft" /></button>
          <span className="mm-present-t">{present + 1} / {frameList.length} · {frameList[present]?.text || t("mm.frame")}</span>
          <button className="mm-icon" onClick={() => setPresent((i) => Math.min(frameList.length - 1, (i ?? 0) + 1))} disabled={present >= frameList.length - 1} aria-label={t("mm.nextFrame")}><Icon name="chevronRight" /></button>
          <span className="mm-sep" />
          <button className="mm-icon" onClick={stopPresent} aria-label={t("mm.endPresent")} title={`${t("mm.endPresent")} (Esc)`}><Icon name="close" /></button>
        </div>
      )}

      {!selected && !editing && tool === "select" && !linkDraft && nodes.length <= 1 && !items.length && present == null && <div className="mm-ui mm-hint">{t(layout.rootId ? "mm.hint" : "mm.boardHint")}</div>}
      {toast && <div className="mm-ui mm-toast" role="status">{toast}</div>}
    </div>
  );
}

/** Small static preview of a map for the list (estimated node sizes, no measuring). */
/** One board item in a map's thumbnail. */
function previewShape(s: BoardShape): ReactNode {
  const x = s.x - s.w / 2, y = s.y - s.h / 2;
  const c = SHAPE_HEX[s.color];
  if (s.shape === "table") {
    const tb = tableOf(s);
    const rh = s.h / tb.rows.length;
    let at = x;
    return (
      <g key={s.id}>
        <rect x={x} y={y} width={s.w} height={s.h} fill={`${c}22`} stroke={`${c}aa`} strokeWidth={3} />
        {tb.header && <rect x={x} y={y} width={s.w} height={rh} fill={`${c}55`} />}
        {tb.rows.slice(1).map((_, i) => <line key={`r${i}`} x1={x} x2={x + s.w} y1={y + rh * (i + 1)} y2={y + rh * (i + 1)} stroke={`${c}88`} strokeWidth={2} />)}
        {tb.cols.slice(0, -1).map((w, i) => { at += w * s.w; return <line key={`c${i}`} x1={at} x2={at} y1={y} y2={y + s.h} stroke={`${c}88`} strokeWidth={2} />; })}
      </g>
    );
  }
  if (s.shape === "frame") return <rect key={s.id} x={x} y={y} width={s.w} height={s.h} rx={6} fill={`${c}14`} stroke={`${c}88`} strokeWidth={3} />;
  if (s.shape === "image") return s.src ? <image key={s.id} href={s.src} x={x} y={y} width={s.w} height={s.h} preserveAspectRatio="none" /> : null;
  if (s.shape === "ink") return <path key={s.id} transform={`translate(${x} ${y})`} d={inkPath(decodeInk(s.points, s.w, s.h))} fill="none" stroke={c} strokeWidth={(s.strokeWidth ?? 3) * 1.5} strokeLinecap="round" opacity={s.brush === "marker" ? 0.45 : 1} />;
  if (s.shape === "stamp") return <text key={s.id} x={s.x} y={s.y} fontSize={Math.min(s.w, s.h) * 0.78} textAnchor="middle" dominantBaseline="central">{s.text}</text>;
  if (s.shape === "sticky" || s.shape === "text")
    return <rect key={s.id} x={x} y={y} width={s.w} height={s.h} rx={4} fill={s.shape === "sticky" ? STICKY_HEX[s.color] : "none"} stroke="none" />;
  const fill = s.fill ?? "tint";
  return (
    <path key={s.id} transform={`translate(${x} ${y})`} d={shapePath(s.shape, s.w, s.h)}
      fill={fill === "none" ? "none" : fill === "solid" ? c : `${c}33`} stroke={s.stroke === "none" ? "none" : SHAPE_HEX[s.stroke ?? s.color]} strokeWidth={3} />
  );
}

export function MindMapPreview({ nodes, shapes = [] }: { nodes: MindNode[]; shapes?: BoardShape[] }) {
  const lay = useMemo(() => {
    const sizes = new Map(nodes.map((n) => [n.id, { w: Math.min(220, 28 + n.text.length * 7.2), h: n.parentId == null ? 44 : 30 }]));
    return layoutMindMap(nodes, sizes);
  }, [nodes]);
  const root = findRoot(nodes);
  if (!root && !shapes.length) return <div className="mm-preview empty" />;
  const b = { ...lay.bounds };
  if (!root) Object.assign(b, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  for (const s0 of shapes) {
    const s = aabb({ x: s0.x, y: s0.y, w: s0.w, h: s0.h, rot: s0.rotation });
    b.minX = Math.min(b.minX, s.x - s.w / 2); b.maxX = Math.max(b.maxX, s.x + s.w / 2);
    b.minY = Math.min(b.minY, s.y - s.h / 2); b.maxY = Math.max(b.maxY, s.y + s.h / 2);
  }
  const pad = 20;
  const ordered = [...shapes].sort((a, c) => (a.shape === "frame" ? -1 : 0) - (c.shape === "frame" ? -1 : 0) || a.z - c.z);
  return (
    <svg className="mm-preview" viewBox={`${b.minX - pad} ${b.minY - pad} ${b.maxX - b.minX + pad * 2} ${b.maxY - b.minY + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {ordered.map((s) => {
        const el = previewShape(s);
        return el && s.rotation ? <g key={s.id} transform={`rotate(${s.rotation} ${s.x} ${s.y})`}>{el}</g> : el;
      })}
      {lay.edges.map((e) => {
        const a = lay.placed.get(e.from), bb = lay.placed.get(e.to);
        return a && bb ? <path key={e.to} d={edgePath(a, bb)} stroke={MIND_HEX[e.color]} strokeWidth={a.depth === 0 ? 5 : 3.5} fill="none" opacity={0.85} /> : null;
      })}
      {[...lay.placed.values()].map((p) => (
        <rect key={p.id} x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={p.h / 2}
          fill={p.depth === 0 ? "#f97316" : p.depth === 1 ? `${MIND_HEX[p.color]}33` : "rgba(148,163,184,0.12)"}
          stroke={p.depth === 0 ? "none" : MIND_HEX[p.color]} strokeOpacity={p.depth === 1 ? 0.9 : 0.4} strokeWidth={2.5} />
      ))}
    </svg>
  );
}
