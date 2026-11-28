import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  type ArrowStyle,
  type BoardItem,
  type BoardLink,
  type BoardShape,
  type Box,
  type FontId,
  type Layout,
  type MindColor,
  type MindNode,
  type Placed,
  type ShapeColor,
  type ShapeKind,
  type Side,
  ARROWS,
  FONTS,
  FONT_SIZES,
  MAX_SHAPE_TEXT,
  MIND_COLORS,
  SHAPE_COLORS,
  SHAPE_DEFAULT_COLOR,
  SHAPE_DEFAULT_SIZE,
  arrowHead,
  boundaryPoint,
  canReparent,
  childrenMap,
  clampFont,
  findRoot,
  hitBox,
  layoutMindMap,
  linkEnds,
  linksTouching,
  mindMapToMarkdown,
  nextBranchColor,
  orderBetween,
  outlineOf,
  resizeBox,
  sideOf,
  subtreeIds,
  uuidv7,
} from "@focusdeck/core";
import { Icon, type IconName } from "./Icon";
import { MAX_NODE_TEXT, type NodePatch, createItem, createNode, patchNode, setMapTitle } from "../data/mindmaps";
import { download } from "../data/export";

export const MIND_HEX: Record<MindColor, string> = {
  orange: "#fb923c", amber: "#fbbf24", lime: "#a3e635", teal: "#2dd4bf", sky: "#38bdf8", violet: "#a78bfa", pink: "#f472b6", rose: "#fb7185",
};
/** Shape colours: the strong tone (borders, arrows, text shapes) and the pastel paper of sticky notes. */
export const SHAPE_HEX: Record<ShapeColor, string> = {
  yellow: "#facc15", orange: "#fb923c", green: "#4ade80", teal: "#2dd4bf", blue: "#60a5fa", purple: "#c084fc", pink: "#f472b6", red: "#f87171", gray: "#94a3b8", white: "#f1f5f9",
};
const STICKY_HEX: Record<ShapeColor, string> = {
  yellow: "#fef08a", orange: "#fed7aa", green: "#bbf7d0", teal: "#99f6e4", blue: "#bfdbfe", purple: "#e9d5ff", pink: "#fbcfe8", red: "#fecaca", gray: "#e2e8f0", white: "#ffffff",
};
export const FONT_CSS: Record<FontId, string> = {
  sans: 'var(--font)',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", serif',
  mono: 'var(--mono)',
  hand: '"Bradley Hand", "Segoe Print", "Chalkboard SE", "Comic Sans MS", cursive',
  round: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Nunito", var(--font)',
};
const LINK_DEFAULT = "#94a3b8";

type Tool = "select" | "hand" | "topic" | ShapeKind | "link";
const TOOLS: { tool: Tool; icon: IconName }[] = [
  { tool: "select", icon: "cursor" },
  { tool: "hand", icon: "hand" },
  { tool: "topic", icon: "maps" },
  { tool: "sticky", icon: "sticky" },
  { tool: "rect", icon: "square" },
  { tool: "round", icon: "roundSquare" },
  { tool: "ellipse", icon: "circle" },
  { tool: "diamond", icon: "diamond" },
  { tool: "text", icon: "text" },
  { tool: "link", icon: "arrow" },
];

interface View { x: number; y: number; k: number }
interface Patch { id: string; fields: NodePatch }
interface Step { undo: Patch[]; redo: Patch[] }
type Drop = { kind: "child" | "before" | "after"; target: string } | { kind: "side"; side: Side; order: number } | null;
type Rect = { x: number; y: number; w: number; h: number };
type Handle = "nw" | "ne" | "sw" | "se";

const MIN_K = 0.15;
const MAX_K = 2.5;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
const viewKey = (id: string) => `kairos.mm.view.${id}`;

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

const NO_ITEMS: BoardItem[] = [];

export function MindMapEditor({ mapId, title, nodes: stored, items: storedItems = NO_ITEMS }: { mapId: string; title: string; nodes: MindNode[]; items?: BoardItem[] }) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLDivElement>(null);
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
  /** A group being dragged: how far it has moved so far (map units), and whether the tree goes along. */
  const [group, setGroup] = useState<{ dx: number; dy: number; tree: boolean } | null>(null);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string; selectAll: boolean } | null>(null);
  const fresh = useRef<string | null>(null); // a just-created node/shape; a node is dropped again if left empty
  const [tool, setTool] = useState<Tool>("select");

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
  const [menu, setMenu] = useState<"export" | "help" | "palette" | "font" | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; drop: Drop } | null>(null);
  const [live, setLive] = useState<({ id: string } & Rect) | null>(null); // a shape being moved or resized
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
  const shapes = useMemo(() => items.filter((i): i is BoardShape => i.kind === "shape").sort((a, b) => a.z - b.z), [items]);
  const links = useMemo(() => items.filter((i): i is BoardLink => i.kind === "link"), [items]);
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const exists = (id: string) => byId.has(id) || itemById.has(id);

  // ---------- persistence of the view, and the map title following the root text ----------
  useEffect(() => {
    if (!fitted.current) return;
    const h = setTimeout(() => localStorage.setItem(viewKey(mapId), JSON.stringify(view)), 300);
    return () => clearTimeout(h);
  }, [view, mapId]);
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
    live?.id === s.id ? live : group && selSet.has(s.id) ? { x: s.x + group.dx, y: s.y + group.dy, w: s.w, h: s.h } : s;
  const boxOf = (id: string): Box | null => {
    const s = itemById.get(id);
    if (s?.kind === "shape") {
      const r = shapeRect(s);
      const h = Math.max(r.h, sizes.get(id)?.h ?? 0);
      return { x: r.x, y: r.y - r.h / 2 + h / 2, w: r.w, h, outline: outlineOf(s.shape) };
    }
    const p = layout.placed.get(id);
    return p && sizes.has(id) ? { x: p.x, y: p.y, w: p.w, h: p.h, outline: "rect" } : null;
  };

  // ---------- view helpers ----------
  const contentBounds = () => {
    const b = layout.rootId ? { ...layout.bounds } : { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const s of shapes) {
      b.minX = Math.min(b.minX, s.x - s.w / 2);
      b.maxX = Math.max(b.maxX, s.x + s.w / 2);
      b.minY = Math.min(b.minY, s.y - s.h / 2);
      b.maxY = Math.max(b.maxY, s.y + s.h / 2);
    }
    return b;
  };
  const fit = () => {
    const el = canvasRef.current;
    if (!el) return;
    const left = 64, top = 56; // room for the tool bar on the left and the header on top
    if (!layout.rootId && !shapes.length) {
      // an empty board: put the origin in the middle at 100%
      setView({ k: 1, x: left + (el.clientWidth - left) / 2, y: top + (el.clientHeight - top) / 2 });
      return;
    }
    const { minX, minY, maxX, maxY } = contentBounds();
    const pad = 28; // screen pixels around the content
    const w = el.clientWidth - left, h = el.clientHeight - top;
    const k = clampK(Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxY - minY), 1.25));
    setView({ k, x: left + w / 2 - k * ((minX + maxX) / 2), y: top + h / 2 - k * ((minY + maxY) / 2) });
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useLayoutEffect(() => {
    if (fitted.current || nodes.some((n) => !layout.hidden.has(n.id) && !sizes.has(n.id)) || shapes.some((x) => !sizes.has(x.id))) return;
    fitted.current = true;
    fitRef.current();
  }, [layout, nodes, sizes, shapes]);

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const el = canvasRef.current;
    if (!el) return;
    const v = viewRef.current;
    const cx = px ?? el.clientWidth / 2, cy = py ?? el.clientHeight / 2;
    const k = clampK(v.k * factor);
    setView({ k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k });
  }, []);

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
  const addTopic = (at: { x: number; y: number }) => {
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
  const startEdit = (id: string, text?: string) => {
    if (!exists(id)) return;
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

  /** Adds a shape or arrow optimistically. */
  const spawnItem = (item: BoardItem, edit: boolean) => {
    setGhostItems((gs) => [...gs, item]);
    const write = createItem(item);
    writes.current.set(item.id, write);
    void write.finally(() => writes.current.delete(item.id));
    record({ undo: [{ id: item.id, fields: { deletedAt: Date.now() } }], redo: [{ id: item.id, fields: { deletedAt: null } }] });
    setMenu(null);
    setSelected(item.id);
    if (edit) {
      fresh.current = item.id;
      setEditing({ id: item.id, text: "", selectAll: false });
    }
  };
  const topZ = () => shapes.reduce((m, s) => Math.max(m, s.z), 0) + 1;

  const addShape = (kind: ShapeKind, at: { x: number; y: number }) => {
    const size = SHAPE_DEFAULT_SIZE[kind];
    spawnItem({ id: uuidv7(), mapId, kind: "shape", shape: kind, x: Math.round(at.x), y: Math.round(at.y), ...size, text: "", color: SHAPE_DEFAULT_COLOR[kind], fontFamily: kind === "sticky" ? "hand" : null, fontSize: null, z: topZ() }, true);
  };

  const addLink = (fromId: string, toId: string) => {
    if (fromId === toId || !exists(fromId) || !exists(toId)) return;
    if (links.some((l) => (l.fromId === fromId && l.toId === toId) || (l.fromId === toId && l.toId === fromId))) return; // already connected
    spawnItem({ id: uuidv7(), mapId, kind: "link", fromId, toId, text: "", color: null, arrow: "end", dashed: false }, false);
  };

  const duplicateShape = (id: string) => {
    const s = itemById.get(id);
    if (s?.kind !== "shape") return;
    spawnItem({ ...s, id: uuidv7(), x: s.x + 32, y: s.y + 32, z: topZ() }, false);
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

  /** Deletes nodes (with their branches), shapes and arrows; arrows attached to deleted things go too. */
  const removeMany = async (targets: string[]) => {
    // the centre alone is only deleted once its branches are gone (Select all + Delete clears everything)
    const list = targets.filter((id) => exists(id) && !(targets.length === 1 && id === layout.rootId && hasKids(id)));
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
    setGhostItems((gs) => gs.filter((g) => !gone.has(g.id)));
    await run({ undo: all.map((x) => ({ id: x, fields: { deletedAt: null } })), redo: all.map((x) => ({ id: x, fields: { deletedAt: now } })) });
    setSelected(next);
  };
  const remove = (id: string) => removeMany([id]);

  /** Copies the selected shapes (and arrows between them) a little down and to the right. */
  const duplicateMany = (ids: string[]) => {
    const copies = new Map<string, string>();
    const made: BoardItem[] = [];
    let z = topZ();
    for (const id of ids) {
      const s = itemById.get(id);
      if (s?.kind !== "shape") continue;
      const nid = uuidv7();
      copies.set(id, nid);
      made.push({ ...s, id: nid, x: s.x + 32, y: s.y + 32, z: z++ });
    }
    for (const l of links) {
      if (copies.has(l.fromId) && copies.has(l.toId)) made.push({ ...l, id: uuidv7(), fromId: copies.get(l.fromId)!, toId: copies.get(l.toId)! });
    }
    if (!made.length) return;
    setGhostItems((gs) => [...gs, ...made]);
    for (const it of made) {
      const w = createItem(it);
      writes.current.set(it.id, w);
      void w.finally(() => writes.current.delete(it.id));
    }
    const now = Date.now();
    record({ undo: made.map((it) => ({ id: it.id, fields: { deletedAt: now } })), redo: made.map((it) => ({ id: it.id, fields: { deletedAt: null } })) });
    setSelection(made.filter((it) => it.kind === "shape").map((it) => it.id));
  };

  /** Moves the selected shapes, and the whole tree if any of its nodes is selected, by (dx, dy). */
  const moveGroup = async (ids: string[], dx: number, dy: number) => {
    if (!dx && !dy) return;
    const undo: Patch[] = [], redo: Patch[] = [];
    let tree = false;
    for (const id of ids) {
      const s = itemById.get(id);
      if (s?.kind === "shape") {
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

  const toggleCollapse = async (id: string) => {
    const n = byId.get(id);
    if (!n || !(kids.get(id)?.length)) return;
    await run({ undo: [{ id, fields: { collapsed: n.collapsed } }], redo: [{ id, fields: { collapsed: !n.collapsed } }] });
    if (!n.collapsed && selected && selected !== id && subtreeIds(nodes, id).includes(selected)) setSelected(id);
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
    const max = item ? MAX_SHAPE_TEXT : MAX_NODE_TEXT;
    const text = (editRef.current?.innerText ?? liveText.current).replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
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
      setGhosts((gs) => gs.filter((g) => g.id !== id));
      setGhostItems((gs) => gs.filter((g) => g.id !== id));
      setSelected(item ? null : (parentOf.get(id) ?? layout.rootId));
      void settled(id).then(() => patchNode(id, { deletedAt: Date.now() }));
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

  const onEditKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.nativeEvent.isComposing) return;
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
    const sel = selected && exists(selected) ? selected : null;
    const selItem = sel ? itemById.get(sel) : undefined;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      void (e.shiftKey ? redo() : undo());
      return;
    }
    if (mod && e.key.toLowerCase() === "y") return e.preventDefault(), void redo();
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setSelection([...shapes.map((x) => x.id), ...layout.placed.keys()]);
      return;
    }
    if (e.key === " ") {
      e.preventDefault();
      if (!e.repeat) {
        space.current = { held: true, used: false };
        setSpaceHeld(true);
      }
      return;
    }
    if (selection.length > 1) {
      if (mod && e.key.toLowerCase() === "d") return e.preventDefault(), duplicateMany(selection);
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
    if (mod && e.key.toLowerCase() === "d" && selItem?.kind === "shape") return e.preventDefault(), duplicateShape(selItem.id);
    if (mod && (e.key === "=" || e.key === "+")) return e.preventDefault(), zoomAt(1.2);
    if (mod && e.key === "-") return e.preventDefault(), zoomAt(1 / 1.2);
    if ((mod && e.key === "0") || (e.shiftKey && e.code === "Digit1")) return e.preventDefault(), fit();
    if (mod || e.altKey) return;
    if (e.key === "Escape") {
      setSelected(null);
      setMenu(null);
      setLinkDraft(null);
      setTool("select");
      return;
    }
    if (selItem) {
      if (e.key === "Delete" || e.key === "Backspace") return e.preventDefault(), void remove(selItem.id);
      if (e.key === "Enter" || e.key === "F2") return e.preventDefault(), startEdit(selItem.id);
      if (selItem.kind === "shape" && e.key.startsWith("Arrow")) {
        e.preventDefault();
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
    if (sel && e.key.length === 1 && !e.nativeEvent.isComposing) {
      e.preventDefault();
      startEdit(sel, e.key);
    }
  };

  // ---------- pointer: pan, pinch, select, move, resize, connect ----------
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    pan?: { sx: number; sy: number; vx: number; vy: number; moved: boolean };
    pinch?: { d: number; mx: number; my: number; v: View };
    node?: { id: string; sx: number; sy: number; moved: boolean; wasSelected: boolean };
    shape?: { id: string; sx: number; sy: number; orig: Rect; moved: boolean; wasSelected: boolean };
    resize?: { id: string; handle: Handle; sx: number; sy: number; orig: Rect };
    link?: { from: string; sx: number; sy: number; moved: boolean };
    group?: { sx: number; sy: number; ids: string[]; moved: boolean; clickId: string; wasSelected: boolean };
    marquee?: { sx: number; sy: number; base: string[]; moved: boolean };
    hold?: ReturnType<typeof setTimeout>;
    lastTap?: { id: string; at: number };
  }>({ pointers: new Map() });
  /** Space held down: dragging pans (like the hand tool). A short press without dragging collapses a node. */
  const space = useRef({ held: false, used: false });
  const [spaceHeld, setSpaceHeld] = useState(false);

  /** Shapes and visible nodes touched by a rectangle in screen coordinates. */
  const hitsIn = (x1: number, y1: number, x2: number, y2: number): string[] => {
    const a = toMap(Math.min(x1, x2), Math.min(y1, y2));
    const b = toMap(Math.max(x1, x2), Math.max(y1, y2));
    const overlaps = (cx: number, cy: number, w: number, h: number) => cx + w / 2 >= a.x && cx - w / 2 <= b.x && cy + h / 2 >= a.y && cy - h / 2 <= b.y;
    const out: string[] = [];
    for (const sh of shapes) {
      const bx = boxOf(sh.id);
      if (bx && overlaps(bx.x, bx.y, bx.w, bx.h)) out.push(sh.id);
    }
    for (const pl of layout.placed.values()) if (overlaps(pl.x, pl.y, pl.w, pl.h)) out.push(pl.id);
    return out;
  };
  const toggleSel = (id: string) => setSelection((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toMap = (x: number, y: number) => {
    const v = viewRef.current;
    return { x: (x - v.x) / v.k, y: (y - v.y) / v.k };
  };

  /** The shape (front-most first) or node under a map point. */
  const itemAt = (pt: { x: number; y: number }, except?: string): string | null => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const s = shapes[i]!;
      if (s.id === except) continue;
      const b = boxOf(s.id);
      if (b && hitBox(b, pt, 6)) return s.id;
    }
    for (const p of layout.placed.values()) {
      if (p.id === except) continue;
      if (Math.abs(pt.x - p.x) <= p.w / 2 + 6 && Math.abs(pt.y - p.y) <= p.h / 2 + 6) return p.id;
    }
    return null;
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
  const beginLink = (from: string, at: { x: number; y: number }) => {
    setSelected(null);
    setMenu(null);
    setLinkDraft({ from, ...toMap(at.x, at.y), over: null });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (target.closest(".mm-editing, .mm-ui")) return;
    if (editing) finishEdit();
    setMenu(null);
    const toggle = target.closest<HTMLElement>("[data-toggle]");
    if (toggle) {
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
      g.pan = g.node = g.shape = g.resize = g.link = g.group = g.marquee = undefined;
      clearTimeout(g.hold);
      setDrag(null);
      setLive(null);
      setGroup(null);
      setMarquee(null);
      return;
    }
    const mp = toMap(p.x, p.y);
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;

    // the hand tool, a held Space or the middle mouse button pan wherever you press
    if (tool === "hand" || e.button === 1 || space.current.held) {
      if (space.current.held) space.current.used = true;
      e.preventDefault();
      g.pan = { sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: true };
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
    const handle = target.closest<HTMLElement>("[data-handle]");
    if (handle) {
      const id = handle.dataset.for!;
      const s = itemById.get(id);
      if (s?.kind === "shape") g.resize = { id, handle: handle.dataset.handle as Handle, sx: p.x, sy: p.y, orig: shapeRect(s) };
      return;
    }
    const dot = target.closest<HTMLElement>("[data-connect]");
    if (dot) {
      g.link = { from: dot.dataset.connect!, sx: p.x, sy: p.y, moved: false };
      beginLink(dot.dataset.connect!, p);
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
      addShape(tool, mp);
      setTool("select");
      return;
    }
    const linkEl = target.closest<SVGElement>("[data-link]");
    if (linkEl) {
      const id = linkEl.dataset.link!;
      const now = Date.now();
      if (selected === id || (g.lastTap?.id === id && now - g.lastTap.at < 350)) startEdit(id);
      else setSelected(id);
      g.lastTap = { id, at: now };
      return;
    }
    const shapeEl = target.closest<HTMLElement>("[data-shape]");
    if (shapeEl) {
      const id = shapeEl.dataset.shape!;
      const s = itemById.get(id);
      if (additive) return toggleSel(id);
      if (selection.length > 1 && selSet.has(id)) {
        g.group = { sx: p.x, sy: p.y, ids: selection, moved: false, clickId: id, wasSelected: true };
        return;
      }
      if (s?.kind === "shape") {
        g.shape = { id, sx: p.x, sy: p.y, orig: shapeRect(s), moved: false, wasSelected: selected === id };
        setSelected(id);
      }
      return;
    }
    const nodeEl = target.closest<HTMLElement>("[data-node]");
    if (nodeEl) {
      const id = nodeEl.dataset.node!;
      if (additive) return toggleSel(id);
      if (selection.length > 1 && selSet.has(id)) {
        g.group = { sx: p.x, sy: p.y, ids: selection, moved: false, clickId: id, wasSelected: true };
        return;
      }
      if (id === layout.rootId) {
        // dragging the centre moves the whole tree
        g.group = { sx: p.x, sy: p.y, ids: [id], moved: false, clickId: id, wasSelected: selected === id };
        setSelected(id);
        return;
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
    if (!g.pointers.has(e.pointerId)) {
      // click-to-connect: the arrow follows the (hovering) mouse
      if (linkDraft) {
        const mp = toMap(p.x, p.y);
        setLinkDraft({ ...linkDraft, ...mp, over: itemAt(mp, linkDraft.from) });
      }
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
    if (g.resize) {
      const r = resizeBox(g.resize.orig, g.resize.handle, (p.x - g.resize.sx) / k, (p.y - g.resize.sy) / k);
      setLive({ id: g.resize.id, ...r });
    } else if (g.link) {
      if (Math.hypot(p.x - g.link.sx, p.y - g.link.sy) > 6) g.link.moved = true;
      const mp = toMap(p.x, p.y);
      setLinkDraft({ from: g.link.from, ...mp, over: itemAt(mp, g.link.from) });
    } else if (g.shape) {
      if (!g.shape.moved && Math.hypot(p.x - g.shape.sx, p.y - g.shape.sy) < 4) return;
      g.shape.moved = true;
      const o = g.shape.orig;
      setLive({ id: g.shape.id, w: o.w, h: o.h, x: Math.round(o.x + (p.x - g.shape.sx) / k), y: Math.round(o.y + (p.y - g.shape.sy) / k) });
    } else if (g.group) {
      if (!g.group.moved && Math.hypot(p.x - g.group.sx, p.y - g.group.sy) < 4) return;
      g.group.moved = true;
      setGroup({ dx: (p.x - g.group.sx) / k, dy: (p.y - g.group.sy) / k, tree: g.group.ids.some((id) => byId.has(id)) });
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
    if (g.pinch) {
      if (g.pointers.size < 2) g.pinch = undefined;
      return;
    }
    if (g.resize) {
      const r = g.resize;
      g.resize = undefined;
      if (live?.id === r.id && !cancelled) commitRect(r.id, live);
      else setLive(null);
    } else if (g.link) {
      const l = g.link;
      g.link = undefined;
      const over = itemAt(toMap(local(e).x, local(e).y), l.from);
      if (l.moved || cancelled) {
        if (over && !cancelled) addLink(l.from, over);
        setLinkDraft(null);
        if (tool === "link") setTool("select");
      }
      // a click (no drag) on the source leaves the arrow following the pointer until the next click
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
        if (s.wasSelected || dbl) startEdit(s.id);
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
        setGroup(null);
      } else if (gr.ids.length > 1) {
        setSelected(gr.clickId); // a plain click inside a group selects just that item
      } else {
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
      if (!g.pan.moved) setSelected(null);
      g.pan = undefined;
    }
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

  const markdown = () => {
    const notes = shapes.filter((s) => s.text.trim()).map((s) => `- ${s.text.replace(/\s*\n\s*/g, " ").trim()}`);
    return (root ? mindMapToMarkdown(nodes) : `# ${title}\n`) + (notes.length ? `\n## ${t("mm.boardNotes")}\n\n${notes.join("\n")}\n` : "");
  };
  const exportMd = () => {
    download(`${(title || "mind-map").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "mind-map"}.md`, "text/markdown", markdown());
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
      const ends = a && b ? linkEnds(a, b) : null;
      return ends ? { l, ...ends } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x != null);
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
    const segs = [...drawn, ...(draft ? [draft] : [])];
    if (!segs.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of segs) {
      minX = Math.min(minX, s.x1, s.x2); maxX = Math.max(maxX, s.x1, s.x2);
      minY = Math.min(minY, s.y1, s.y2); maxY = Math.max(maxY, s.y1, s.y2);
    }
    const pad = 30;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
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

  const fontMenu = (fontFamily: FontId | null | undefined, fontSize: number | null | undefined, ids: string[], defaultSize: number) => (
    <div className="mm-menu mm-fontmenu">
      <div className="mm-fonts">
        {FONTS.map((f) => (
          <button key={f} className={(fontFamily ?? "sans") === f ? "on" : ""} style={{ fontFamily: FONT_CSS[f] }} onClick={() => void changeMany(ids, { fontFamily: f === "sans" ? null : f })}>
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
    </div>
  );
  const nodeDefaultSize = (p?: Placed) => (p?.depth === 0 ? 18 : p?.depth === 1 ? 15 : 14);

  return (
    <div className="mm-editor" onKeyDown={(e) => e.key === "Escape" && menu && (setMenu(null), canvasRef.current?.focus())}>
      <div
        ref={canvasRef}
        className={`mm-canvas${drag ? " dragging" : ""}${tool === "hand" || spaceHeld ? " panning" : tool !== "select" || linkDraft ? " placing" : ""}`}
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
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k}px ${24 * view.k}px` }}
      >
        <div className="mm-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <svg className="mm-edges" width="1" height="1" aria-hidden="true">
            {layout.edges.map((ed) => {
              const a = layout.placed.get(ed.from), b = layout.placed.get(ed.to);
              if (!a || !b || !sizes.has(ed.to)) return null;
              return (
                <path key={ed.to} d={edgePath(a, b)} stroke={MIND_HEX[ed.color]} strokeWidth={a.depth === 0 ? 3 : 2} className={dragged?.has(ed.to) ? "ghosted" : undefined} />
              );
            })}
          </svg>

          {shapes.map((s) => {
            const r = shapeRect(s);
            const isEditing = editing?.id === s.id;
            const isSel = selSet.has(s.id);
            const single = selected === s.id;
            const style: CSSProperties & Record<string, string | number> = {
              left: r.x - r.w / 2, top: r.y - r.h / 2, width: r.w, minHeight: r.h, zIndex: 1,
              "--c": SHAPE_HEX[s.color], "--paper": STICKY_HEX[s.color],
              ...textStyle(s.fontFamily, s.fontSize),
            };
            return (
              <div
                key={s.id}
                data-shape={s.id}
                ref={regEl(s.id)}
                className={["mm-shape", `sh-${s.shape}`, isSel ? "selected" : "", isEditing ? "mm-editing" : "", linkTarget === s.id ? "link-target" : ""].filter(Boolean).join(" ")}
                style={style}
              >
                {s.shape === "diamond" && (
                  <svg className="mm-diamond" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="50,1.5 98.5,50 50,98.5 1.5,50" vectorEffect="non-scaling-stroke" /></svg>
                )}
                {isEditing ? editable(s.id, t(s.shape === "sticky" ? "mm.stickyPlaceholder" : "mm.shapePlaceholder")) : <div className="mm-text">{s.text}</div>}
                {single && !isEditing && !group && (
                  <>
                    {(["nw", "ne", "sw", "se"] as const).map((h) => <span key={h} className={`mm-handle ${h}`} data-handle={h} data-for={s.id} />)}
                    {(["n", "e", "s", "w"] as const).map((d) => <span key={d} className={`mm-connect ${d}`} data-connect={s.id} title={t("mm.connect")} />)}
                  </>
                )}
              </div>
            );
          })}

          {svgBox && (
            <svg className="mm-links" style={{ left: svgBox.x, top: svgBox.y }} width={svgBox.w} height={svgBox.h} aria-hidden="true">
              <g transform={`translate(${-svgBox.x} ${-svgBox.y})`}>
                {drawn.map(({ l, x1, y1, x2, y2 }) => {
                  const c = l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT;
                  const isSel = selSet.has(l.id);
                  return (
                    <g key={l.id} className={isSel ? "selected" : undefined}>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={isSel ? 3 : 2} strokeDasharray={l.dashed ? "8 7" : undefined} strokeLinecap="round" />
                      {l.arrow !== "none" && <polygon points={arrowHead(x1, y1, x2, y2)} fill={c} />}
                      {l.arrow === "both" && <polygon points={arrowHead(x2, y2, x1, y1)} fill={c} />}
                      <line className="mm-link-hit" data-link={l.id} x1={x1} y1={y1} x2={x2} y2={y2} />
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

          {drawn.map(({ l, x1, y1, x2, y2 }) =>
            l.text || editing?.id === l.id ? (
              <div
                key={`lbl-${l.id}`}
                className={`mm-link-label${editing?.id === l.id ? " mm-editing" : ""}${selSet.has(l.id) ? " selected" : ""}`}
                style={{ left: (x1 + x2) / 2, top: (y1 + y2) / 2, ["--c" as string]: l.color ? SHAPE_HEX[l.color] : LINK_DEFAULT }}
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
                {hasKids(n.id) && (n.collapsed || selected === n.id) && (
                  <button type="button" className={`mm-toggle ${p.dir === -1 ? "left" : "right"}${n.collapsed ? " closed" : ""}`} data-toggle={n.id} aria-label={n.collapsed ? t("mm.expand") : t("mm.collapse")}>
                    {n.collapsed ? p.childCount : "–"}
                  </button>
                )}
              </div>
            );
          })}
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
        <div className="mm-menu-wrap">
          <button className="mm-icon" onClick={() => setMenu(menu === "export" ? null : "export")} aria-label={t("mm.export")} aria-expanded={menu === "export"}><Icon name="download" /></button>
          {menu === "export" && (
            <div className="mm-menu" role="menu">
              <button role="menuitem" onClick={exportMd}><Icon name="download" size={18} />{t("mm.exportMd")}</button>
              <button role="menuitem" onClick={() => void copyOutline()}><Icon name="copy" size={18} />{t("mm.copyOutline")}</button>
            </div>
          )}
        </div>
        <div className="mm-menu-wrap hide-sm">
          <button className="mm-icon" onClick={() => setMenu(menu === "help" ? null : "help")} aria-label={t("mm.shortcuts")} aria-expanded={menu === "help"}>?</button>
          {menu === "help" && (
            <div className="mm-menu mm-help">
              {(["tab", "enter", "type", "f2", "space", "del", "arrows", "drag", "shapes", "connect", "multi", "selectAll", "pan", "undo", "zoom", "fit"] as const).map((k) => (
                <div key={k} className="mm-help-row"><kbd>{t(`mm.keys.${k}.k`)}</kbd><span>{t(`mm.keys.${k}.d`)}</span></div>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="mm-ui mm-tools" role="toolbar" aria-label={t("mm.tools")}>
        {TOOLS.map(({ tool: tl, icon }) => (
          <button
            key={tl}
            className={`mm-icon${tool === tl ? " on" : ""}`}
            aria-pressed={tool === tl}
            disabled={tl === "topic" && !!layout.rootId}
            aria-label={t(`mm.tool.${tl}`)}
            title={t(`mm.tool.${tl}`)}
            onClick={() => {
              if (editing) finishEdit();
              setLinkDraft(null);
              setMenu(null);
              setTool(tool === tl ? "select" : tl);
            }}
          >
            <Icon name={icon} />
          </button>
        ))}
      </div>

      {(tool !== "select" || linkDraft) && !editing && (
        <div className="mm-ui mm-hint" role="status">
          {linkDraft ? t("mm.linkHint") : tool === "link" ? t("mm.linkStart") : t("mm.placeHint", { shape: t(`mm.tool.${tool}`) })}
        </div>
      )}

      {selNode && selPlaced && !editing && !drag && !linkDraft && tool === "select" && (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.nodeTools")}>
          <button className="mm-tool" onClick={() => void addChild(selNode.id)} title={`${t("mm.addChild")} (Tab)`}><Icon name="addChild" /><span>{t("mm.addChild")}</span></button>
          {selNode.parentId != null && (
            <button className="mm-tool" onClick={() => void addSibling(selNode.id)} title={`${t("mm.addSibling")} (Enter)`}><Icon name="addSibling" /><span>{t("mm.addSibling")}</span></button>
          )}
          <button className="mm-tool" onClick={() => startEdit(selNode.id)} title={`${t("mm.edit")} (F2)`}><Icon name="edit" /><span>{t("mm.edit")}</span></button>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setMenu(menu === "palette" ? null : "palette")} aria-expanded={menu === "palette"} title={t("mm.color")}>
              <span className="mm-swatch" style={{ background: MIND_HEX[selPlaced.color] }} /><span>{t("mm.color")}</span>
            </button>
            {menu === "palette" && (
              <div className="mm-menu mm-palette">
                {selPlaced.depth >= 2 && <button className={`mm-dot auto${selNode.color == null ? " on" : ""}`} onClick={() => { void change(selNode.id, { color: null }); setMenu(null); }} title={t("mm.autoColor")} aria-label={t("mm.autoColor")}>A</button>}
                {MIND_COLORS.map((c) => (
                  <button key={c} className={`mm-dot${selNode.color === c ? " on" : ""}`} style={{ background: MIND_HEX[c] }} aria-label={c} onClick={() => { void change(selNode.id, { color: c }); setMenu(null); }} />
                ))}
              </div>
            )}
          </div>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setMenu(menu === "font" ? null : "font")} aria-expanded={menu === "font"} title={t("mm.font")}><Icon name="font" /><span>{t("mm.font")}</span></button>
            {menu === "font" && fontMenu(selNode.fontFamily, selNode.fontSize, [selNode.id], nodeDefaultSize(selPlaced))}
          </div>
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

      {selItem?.kind === "shape" && !editing && !live && !linkDraft && tool === "select" && (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.shapeTools")}>
          <button className="mm-tool" onClick={() => startEdit(selItem.id)} title={`${t("mm.edit")} (Enter)`}><Icon name="edit" /><span>{t("mm.edit")}</span></button>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setMenu(menu === "palette" ? null : "palette")} aria-expanded={menu === "palette"} title={t("mm.color")}>
              <span className="mm-swatch" style={{ background: selItem.shape === "sticky" ? STICKY_HEX[selItem.color] : SHAPE_HEX[selItem.color] }} /><span>{t("mm.color")}</span>
            </button>
            {menu === "palette" && (
              <div className="mm-menu mm-palette">
                {SHAPE_COLORS.map((c) => (
                  <button key={c} className={`mm-dot${selItem.color === c ? " on" : ""}`} style={{ background: selItem.shape === "sticky" ? STICKY_HEX[c] : SHAPE_HEX[c] }} aria-label={c} onClick={() => { void change(selItem.id, { color: c }); setMenu(null); }} />
                ))}
              </div>
            )}
          </div>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setMenu(menu === "font" ? null : "font")} aria-expanded={menu === "font"} title={t("mm.font")}><Icon name="font" /><span>{t("mm.font")}</span></button>
            {menu === "font" && fontMenu(selItem.fontFamily, selItem.fontSize, [selItem.id], selItem.shape === "text" ? 18 : 16)}
          </div>
          <button className="mm-tool" onClick={(e) => beginLink(selItem.id, local(e))} title={t("mm.connect")}><Icon name="arrow" /><span>{t("mm.arrow")}</span></button>
          <button className="mm-tool hide-xs" onClick={() => void change(selItem.id, { z: topZ() })} title={t("mm.front")}><Icon name="arrowUp" /><span>{t("mm.front")}</span></button>
          <button className="mm-tool hide-xs" onClick={() => duplicateShape(selItem.id)} title={`${t("mm.duplicate")} (⌘D)`}><Icon name="copy" /><span>{t("mm.duplicate")}</span></button>
          <button className="mm-tool danger" onClick={() => void remove(selItem.id)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
        </div>
      )}

      {selItem?.kind === "link" && !editing && !linkDraft && tool === "select" && (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.arrowTools")}>
          <button className="mm-tool" onClick={() => startEdit(selItem.id)}><Icon name="text" /><span>{t("mm.label")}</span></button>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setMenu(menu === "palette" ? null : "palette")} aria-expanded={menu === "palette"} title={t("mm.color")}>
              <span className="mm-swatch" style={{ background: selItem.color ? SHAPE_HEX[selItem.color] : LINK_DEFAULT }} /><span>{t("mm.color")}</span>
            </button>
            {menu === "palette" && (
              <div className="mm-menu mm-palette">
                {SHAPE_COLORS.map((c) => (
                  <button key={c} className={`mm-dot${selItem.color === c ? " on" : ""}`} style={{ background: SHAPE_HEX[c] }} aria-label={c} onClick={() => { void change(selItem.id, { color: c }); setMenu(null); }} />
                ))}
              </div>
            )}
          </div>
          <button
            className="mm-tool"
            onClick={() => void change(selItem.id, { arrow: ARROWS[(ARROWS.indexOf(selItem.arrow) + 1) % ARROWS.length] as ArrowStyle })}
            title={t("mm.arrowEnds")}
          >
            <span className="mm-arrowstyle">{selItem.arrow === "end" ? "→" : selItem.arrow === "both" ? "↔" : "—"}</span><span>{t("mm.arrowEnds")}</span>
          </button>
          <button className={`mm-tool${selItem.dashed ? " on" : ""}`} onClick={() => void change(selItem.id, { dashed: !selItem.dashed })} aria-pressed={selItem.dashed}><Icon name="dashed" /><span>{t("mm.dashed")}</span></button>
          <button className="mm-tool danger" onClick={() => void remove(selItem.id)}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
        </div>
      )}

      {selection.length > 1 && !editing && !linkDraft && tool === "select" && !group && !marquee && (() => {
        const shapeIds = selection.filter((id) => itemById.get(id)?.kind === "shape");
        const colourIds = selection.filter((id) => itemById.has(id));
        const textIds = selection.filter((id) => byId.has(id) || itemById.get(id)?.kind === "shape");
        const first = (byId.get(textIds[0] ?? "") ?? itemById.get(textIds[0] ?? "")) as { fontFamily?: FontId | null; fontSize?: number | null } | undefined;
        return (
          <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.selectionTools")}>
            <span className="mm-count">{t("mm.selectedCount", { count: selection.length })}</span>
            {colourIds.length > 0 && (
              <div className="mm-menu-wrap">
                <button className="mm-tool" onClick={() => setMenu(menu === "palette" ? null : "palette")} aria-expanded={menu === "palette"}>
                  <Icon name="palette" /><span>{t("mm.color")}</span>
                </button>
                {menu === "palette" && (
                  <div className="mm-menu mm-palette">
                    {SHAPE_COLORS.map((c) => (
                      <button key={c} className="mm-dot" style={{ background: SHAPE_HEX[c] }} aria-label={c} onClick={() => { void changeMany(colourIds, { color: c }); setMenu(null); }} />
                    ))}
                  </div>
                )}
              </div>
            )}
            {textIds.length > 0 && (
              <div className="mm-menu-wrap">
                <button className="mm-tool" onClick={() => setMenu(menu === "font" ? null : "font")} aria-expanded={menu === "font"}><Icon name="font" /><span>{t("mm.font")}</span></button>
                {menu === "font" && fontMenu(first?.fontFamily, first?.fontSize, textIds, 16)}
              </div>
            )}
            {shapeIds.length > 0 && (
              <button className="mm-tool" onClick={() => duplicateMany(selection)} title={`${t("mm.duplicate")} (⌘D)`}><Icon name="copy" /><span>{t("mm.duplicate")}</span></button>
            )}
            <button className="mm-tool danger" onClick={() => void removeMany(selection)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
          </div>
        );
      })()}

      {!selected && !editing && tool === "select" && !linkDraft && nodes.length <= 1 && !items.length && <div className="mm-ui mm-hint">{t(layout.rootId ? "mm.hint" : "mm.boardHint")}</div>}
      {toast && <div className="mm-ui mm-toast" role="status">{toast}</div>}
    </div>
  );
}

/** Small static preview of a map for the list (estimated node sizes, no measuring). */
export function MindMapPreview({ nodes, shapes = [] }: { nodes: MindNode[]; shapes?: BoardShape[] }) {
  const lay = useMemo(() => {
    const sizes = new Map(nodes.map((n) => [n.id, { w: Math.min(220, 28 + n.text.length * 7.2), h: n.parentId == null ? 44 : 30 }]));
    return layoutMindMap(nodes, sizes);
  }, [nodes]);
  const root = findRoot(nodes);
  if (!root && !shapes.length) return <div className="mm-preview empty" />;
  const b = { ...lay.bounds };
  for (const s of shapes) {
    b.minX = Math.min(b.minX, s.x - s.w / 2); b.maxX = Math.max(b.maxX, s.x + s.w / 2);
    b.minY = Math.min(b.minY, s.y - s.h / 2); b.maxY = Math.max(b.maxY, s.y + s.h / 2);
  }
  const pad = 20;
  return (
    <svg className="mm-preview" viewBox={`${b.minX - pad} ${b.minY - pad} ${b.maxX - b.minX + pad * 2} ${b.maxY - b.minY + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {shapes.map((s) =>
        s.shape === "ellipse" ? (
          <ellipse key={s.id} cx={s.x} cy={s.y} rx={s.w / 2} ry={s.h / 2} fill={`${SHAPE_HEX[s.color]}33`} stroke={SHAPE_HEX[s.color]} strokeWidth={3} />
        ) : s.shape === "diamond" ? (
          <polygon key={s.id} points={`${s.x},${s.y - s.h / 2} ${s.x + s.w / 2},${s.y} ${s.x},${s.y + s.h / 2} ${s.x - s.w / 2},${s.y}`} fill={`${SHAPE_HEX[s.color]}33`} stroke={SHAPE_HEX[s.color]} strokeWidth={3} />
        ) : (
          <rect key={s.id} x={s.x - s.w / 2} y={s.y - s.h / 2} width={s.w} height={s.h} rx={s.shape === "round" ? 18 : 4}
            fill={s.shape === "sticky" ? STICKY_HEX[s.color] : s.shape === "text" ? "none" : `${SHAPE_HEX[s.color]}33`}
            stroke={s.shape === "sticky" || s.shape === "text" ? "none" : SHAPE_HEX[s.color]} strokeWidth={3} />
        ),
      )}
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
