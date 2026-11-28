import type { FontId } from "./board";

/**
 * Mind maps: a tree of nodes per map. Positions are never stored; they are computed from the tree
 * (so two devices editing the same map cannot fight over coordinates), with the root in the middle
 * and main branches to its left and right.
 */

export const MIND_COLORS = ["orange", "amber", "lime", "teal", "sky", "violet", "pink", "rose"] as const;
export type MindColor = (typeof MIND_COLORS)[number];
export type Side = "left" | "right";

export interface MindNode {
  id: string;
  mapId: string;
  parentId: string | null;
  text: string;
  /** Explicit colour; null inherits from the branch. */
  color: MindColor | null;
  /** Only meaningful for main branches (children of the root); null = placed automatically. */
  side: Side | null;
  order: number;
  collapsed: boolean;
  /** Text style; null/absent uses the default for the node's level. */
  fontFamily?: FontId | null;
  fontSize?: number | null;
  /** Root only: where the centre of the map sits on the board (default 0,0). Moving it moves the tree. */
  x?: number | null;
  y?: number | null;
}

export interface Size {
  w: number;
  h: number;
}

export interface Placed {
  id: string;
  /** Centre of the node in map coordinates; the root is at (0, 0). */
  x: number;
  y: number;
  w: number;
  h: number;
  depth: number;
  dir: 1 | -1 | 0; // which way the branch grows (0 for the root)
  color: MindColor;
  childCount: number;
}

export interface Edge {
  from: string;
  to: string;
  color: MindColor;
}

export interface Layout {
  placed: Map<string, Placed>;
  edges: Edge[];
  /** Ids hidden under a collapsed ancestor. */
  hidden: Set<string>;
  rootId: string | null;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface LayoutOptions {
  hGap: number;
  vGap: number;
  /** Extra vertical space between main branches. */
  branchGap: number;
  defaultSize: Size;
}

export const DEFAULT_LAYOUT: LayoutOptions = { hGap: 56, vGap: 12, branchGap: 22, defaultSize: { w: 120, h: 40 } };

const byOrder = (a: MindNode, b: MindNode) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** The root is the parentless node with the lowest order (a map has exactly one, but sync may leave strays). */
export function findRoot(nodes: readonly MindNode[]): MindNode | null {
  const roots = nodes.filter((n) => n.parentId == null).sort(byOrder);
  return roots[0] ?? null;
}

/**
 * Children per parent id, sorted. Nodes whose parent no longer exists (deleted on another device
 * while this one added a child), and extra parentless nodes, hang off the root so nothing is lost.
 */
export function childrenMap(nodes: readonly MindNode[]): Map<string, MindNode[]> {
  const root = findRoot(nodes);
  const ids = new Set(nodes.map((n) => n.id));
  const out = new Map<string, MindNode[]>();
  for (const n of nodes) {
    if (n === root) continue;
    let parent = n.parentId != null && ids.has(n.parentId) ? n.parentId : root?.id;
    if (parent == null || parent === n.id) continue;
    // a cycle (two devices moved nodes under each other) also falls back to the root
    if (root && parent !== root.id && isInCycle(nodes, n.id)) parent = root.id;
    const list = out.get(parent) ?? [];
    list.push(n);
    out.set(parent, list);
  }
  for (const list of out.values()) list.sort(byOrder);
  return out;
}

function isInCycle(nodes: readonly MindNode[], id: string): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  let cur = byId.get(id);
  while (cur && cur.parentId != null) {
    if (seen.has(cur.id)) return true;
    seen.add(cur.id);
    cur = byId.get(cur.parentId);
    if (cur?.id === id) return true;
  }
  return false;
}

/** `id` and everything below it. */
export function subtreeIds(nodes: readonly MindNode[], id: string): string[] {
  const kids = childrenMap(nodes);
  const out: string[] = [];
  const walk = (x: string) => {
    out.push(x);
    for (const c of kids.get(x) ?? []) walk(c.id);
  };
  walk(id);
  return out;
}

/** Can `id` be moved under `newParent`? Not onto itself or its own descendants, and the root never moves. */
export function canReparent(nodes: readonly MindNode[], id: string, newParent: string): boolean {
  const root = findRoot(nodes);
  if (!root || id === root.id) return false;
  return !subtreeIds(nodes, id).includes(newParent);
}

/** An order value between two neighbours (either may be missing). */
export function orderBetween(before: number | undefined, after: number | undefined): number {
  if (before == null && after == null) return 1;
  if (before == null) return after! - 1;
  if (after == null) return before + 1;
  return (before + after) / 2;
}

/** Path from the root to `id` (inclusive). */
export function pathTo(nodes: readonly MindNode[], id: string): string[] {
  const kids = childrenMap(nodes);
  const parent = new Map<string, string>();
  for (const [p, list] of kids) for (const c of list) parent.set(c.id, p);
  const out = [id];
  let cur = id;
  while (parent.has(cur)) {
    cur = parent.get(cur)!;
    out.unshift(cur);
  }
  return out;
}

export function layoutMindMap(
  nodes: readonly MindNode[],
  sizes: ReadonlyMap<string, Size>,
  opt: LayoutOptions = DEFAULT_LAYOUT,
  /** Shifts the whole tree (e.g. while it is being dragged), on top of the root's stored position. */
  shift: { dx: number; dy: number } = { dx: 0, dy: 0 },
): Layout {
  const placed = new Map<string, Placed>();
  const edges: Edge[] = [];
  const hidden = new Set<string>();
  const root = findRoot(nodes);
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  if (!root) return { placed, edges, hidden, rootId: null, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  const kids = childrenMap(nodes);
  const size = (id: string) => sizes.get(id) ?? opt.defaultSize;

  const heights = new Map<string, number>();
  const height = (n: MindNode): number => {
    const known = heights.get(n.id);
    if (known != null) return known;
    const list = n.collapsed ? [] : (kids.get(n.id) ?? []);
    const own = size(n.id).h;
    const block = list.reduce((s, c) => s + height(c), 0) + opt.vGap * Math.max(0, list.length - 1);
    const h = Math.max(own, block);
    heights.set(n.id, h);
    return h;
  };
  const hide = (n: MindNode) => {
    for (const c of kids.get(n.id) ?? []) {
      hidden.add(c.id);
      hide(c);
    }
  };

  const place = (n: MindNode, x: number, y: number, depth: number, dir: 1 | -1, color: MindColor) => {
    const s = size(n.id);
    const list = kids.get(n.id) ?? [];
    placed.set(n.id, { id: n.id, x, y, w: s.w, h: s.h, depth, dir, color, childCount: list.length });
    if (n.collapsed) return hide(n);
    let top = y - (list.reduce((sum, c) => sum + height(c), 0) + opt.vGap * Math.max(0, list.length - 1)) / 2;
    for (const c of list) {
      const ch = height(c);
      const cs = size(c.id);
      const cx = x + dir * (s.w / 2 + opt.hGap + cs.w / 2);
      const cColor = c.color ?? color;
      place(c, cx, top + ch / 2, depth + 1, dir, cColor);
      edges.push({ from: n.id, to: c.id, color: cColor });
      top += ch + opt.vGap;
    }
  };

  const rs = size(root.id);
  const ox = (Number.isFinite(root.x) ? root.x! : 0) + shift.dx;
  const oy = (Number.isFinite(root.y) ? root.y! : 0) + shift.dy;
  placed.set(root.id, { id: root.id, x: ox, y: oy, w: rs.w, h: rs.h, depth: 0, dir: 0, color: root.color ?? "orange", childCount: (kids.get(root.id) ?? []).length });

  const main = root.collapsed ? [] : (kids.get(root.id) ?? []);
  if (root.collapsed) hide(root);
  // explicit sides first; automatic ones go to whichever side is shorter so the map stays balanced
  const sides: Record<Side, MindNode[]> = { left: [], right: [] };
  const used: Record<Side, number> = { left: 0, right: 0 };
  for (const n of main) if (n.side) (sides[n.side].push(n), (used[n.side] += height(n) + opt.branchGap));
  for (const n of main) {
    if (n.side) continue;
    const s: Side = used.right <= used.left ? "right" : "left";
    sides[s].push(n);
    used[s] += height(n) + opt.branchGap;
  }
  let colorIx = 0;
  const branchColor = new Map<string, MindColor>();
  for (const n of main) branchColor.set(n.id, n.color ?? branchPalette(colorIx++));

  for (const s of ["right", "left"] as const) {
    const list = sides[s].sort(byOrder);
    const dir = s === "right" ? 1 : -1;
    const total = list.reduce((sum, c) => sum + height(c), 0) + opt.branchGap * Math.max(0, list.length - 1);
    let top = oy - total / 2;
    for (const c of list) {
      const ch = height(c);
      const cs = size(c.id);
      const color = branchColor.get(c.id)!;
      place(c, ox + dir * (rs.w / 2 + opt.hGap * 1.3 + cs.w / 2), top + ch / 2, 1, dir, color);
      edges.push({ from: root.id, to: c.id, color });
      top += ch + opt.branchGap;
    }
  }

  for (const p of placed.values()) {
    bounds.minX = Math.min(bounds.minX, p.x - p.w / 2);
    bounds.maxX = Math.max(bounds.maxX, p.x + p.w / 2);
    bounds.minY = Math.min(bounds.minY, p.y - p.h / 2);
    bounds.maxY = Math.max(bounds.maxY, p.y + p.h / 2);
  }
  return { placed, edges, hidden, rootId: root.id, bounds };
}

/** Colour for the i-th main branch (the root itself is orange, so branches start after it). */
export const branchPalette = (i: number): MindColor => MIND_COLORS[(i + 1) % MIND_COLORS.length]!;

/** The palette colour used least by the given branches (first in palette order on a tie). */
export function nextBranchColor(used: readonly (MindColor | null)[]): MindColor {
  const count = new Map<MindColor, number>();
  for (const c of used) if (c) count.set(c, (count.get(c) ?? 0) + 1);
  let best = branchPalette(0);
  let min = Infinity;
  for (let i = 0; i < MIND_COLORS.length; i++) {
    const c = branchPalette(i);
    const n = count.get(c) ?? 0;
    if (n < min) (min = n), (best = c);
  }
  return best;
}

/** Which side a main branch currently sits on (after automatic balancing). */
export function sideOf(layout: Layout, id: string): Side | null {
  const p = layout.placed.get(id);
  if (!p || p.dir === 0) return null;
  return p.dir === 1 ? "right" : "left";
}

/** Indented Markdown outline of the whole map (root as the heading). */
export function mindMapToMarkdown(nodes: readonly MindNode[]): string {
  const root = findRoot(nodes);
  if (!root) return "";
  const kids = childrenMap(nodes);
  const lines = [`# ${oneLine(root.text)}`, ""];
  const walk = (n: MindNode, depth: number) => {
    for (const c of kids.get(n.id) ?? []) {
      lines.push(`${"  ".repeat(depth)}- ${oneLine(c.text)}`);
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return lines.join("\n") + "\n";
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

export interface OutlineItem {
  text: string;
  children: OutlineItem[];
}

/**
 * Parses pasted text into a tree: indentation (spaces or tabs) gives the depth; list markers
 * (-, *, +, 1.) and Markdown headings are stripped. Blank lines are ignored.
 */
export function parseOutline(text: string): OutlineItem[] {
  const top: OutlineItem[] = [];
  const stack: { indent: number; item: OutlineItem }[] = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    if (!raw.trim()) continue;
    const ws = raw.match(/^[ \t]*/)![0];
    let indent = ws.replace(/\t/g, "    ").length;
    let body = raw.slice(ws.length);
    const heading = body.match(/^(#{1,6})\s+/);
    if (heading) {
      indent = heading[1]!.length - 7; // headings sit above any list (h1 < h2 < ... < 0)
      body = body.slice(heading[0].length);
    } else {
      body = body.replace(/^([-*+•]|\d+[.)])\s+/, "").replace(/^\[[ xX]\]\s+/, "");
    }
    const t = body.trim();
    if (!t) continue;
    const item: OutlineItem = { text: t.slice(0, 500), children: [] };
    while (stack.length && stack[stack.length - 1]!.indent >= indent) stack.pop();
    if (stack.length) stack[stack.length - 1]!.item.children.push(item);
    else top.push(item);
    stack.push({ indent, item });
  }
  return top;
}

export const outlineSize = (items: readonly OutlineItem[]): number => items.reduce((s, i) => s + 1 + outlineSize(i.children), 0);
