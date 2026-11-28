import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  type Layout,
  type MindColor,
  type MindNode,
  type Placed,
  type Side,
  MIND_COLORS,
  canReparent,
  childrenMap,
  findRoot,
  layoutMindMap,
  mindMapToMarkdown,
  nextBranchColor,
  orderBetween,
  sideOf,
  subtreeIds,
  uuidv7,
} from "@focusdeck/core";
import { Icon } from "./Icon";
import { MAX_NODE_TEXT, type NodePatch, createNode, patchNode, setMapTitle } from "../data/mindmaps";
import { download } from "../data/export";

export const MIND_HEX: Record<MindColor, string> = {
  orange: "#fb923c", amber: "#fbbf24", lime: "#a3e635", teal: "#2dd4bf", sky: "#38bdf8", violet: "#a78bfa", pink: "#f472b6", rose: "#fb7185",
};

interface View { x: number; y: number; k: number }
interface Patch { id: string; fields: NodePatch }
interface Step { undo: Patch[]; redo: Patch[] }
type Drop = { kind: "child" | "before" | "after"; target: string } | { kind: "side"; side: Side; order: number } | null;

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

export function MindMapEditor({ mapId, title, nodes: stored }: { mapId: string; title: string; nodes: MindNode[] }) {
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
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string; selectAll: boolean } | null>(null);
  const fresh = useRef<string | null>(null); // a just-created node; dropped again if left empty
  /**
   * Nodes created here but not yet back from the database. They are shown (and editable) at once, so
   * typing right after Tab/Enter lands in the new node instead of racing the write.
   */
  const [ghosts, setGhosts] = useState<MindNode[]>([]);
  const writes = useRef(new Map<string, Promise<unknown>>()); // id -> its create, awaited before patching it
  const nodes = useMemo(() => {
    if (!ghosts.length) return stored;
    const have = new Set(stored.map((n) => n.id));
    return [...stored, ...ghosts.filter((g) => !have.has(g.id))];
  }, [stored, ghosts]);
  useEffect(() => {
    if (ghosts.length && ghosts.some((g) => stored.some((n) => n.id === g.id))) setGhosts((gs) => gs.filter((g) => !stored.some((n) => n.id === g.id)));
  }, [stored, ghosts]);
  const history = useRef<{ past: Step[]; future: Step[] }>({ past: [], future: [] });
  const [, bump] = useState(0);
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState<"export" | "help" | null>(null);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; drop: Drop } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const layout: Layout = useMemo(() => layoutMindMap(nodes, sizes), [nodes, sizes]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const kids = useMemo(() => childrenMap(nodes), [nodes]);
  const parentOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const [p, list] of kids) for (const c of list) m.set(c.id, p);
    return m;
  }, [kids]);
  const root = layout.rootId ? byId.get(layout.rootId) ?? null : null;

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

  // ---------- measuring nodes (their size drives the layout) ----------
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

  // ---------- view helpers ----------
  const fit = useCallback(() => {
    const el = canvasRef.current;
    if (!el || !layout.rootId) return;
    const { minX, minY, maxX, maxY } = layout.bounds;
    const pad = 80;
    const k = clampK(Math.min(el.clientWidth / (maxX - minX + pad * 2), el.clientHeight / (maxY - minY + pad * 2), 1.25));
    setView({ k, x: el.clientWidth / 2 - k * ((minX + maxX) / 2), y: el.clientHeight / 2 - k * ((minY + maxY) / 2) });
  }, [layout]);
  useLayoutEffect(() => {
    if (fitted.current || !layout.rootId || nodes.some((n) => !layout.hidden.has(n.id) && !sizes.has(n.id))) return;
    fitted.current = true;
    fit();
  }, [fit, layout, nodes, sizes]);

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
    if (left < m) dx = m - left; else if (right > el.clientWidth - m) dx = el.clientWidth - m - right;
    if (top < m + 56) dy = m + 56 - top; else if (bottom > el.clientHeight - m - 70) dy = el.clientHeight - m - 70 - bottom;
    if (dx || dy) setView({ ...v, x: v.x + dx, y: v.y + dy });
  }, [selected, layout, sizes]);

  // ---------- history ----------
  const apply = async (patches: Patch[]) => {
    for (const p of patches) {
      await writes.current.get(p.id)?.catch(() => undefined);
      await patchNode(p.id, p.fields);
    }
  };
  const record = (step: Step) => {
    history.current.past.push(step);
    if (history.current.past.length > 200) history.current.past.shift();
    history.current.future = [];
    bump((x) => x + 1);
  };
  const run = async (step: Step) => {
    record(step);
    await apply(step.redo);
  };
  const undo = async () => {
    const s = history.current.past.pop();
    if (!s) return;
    history.current.future.push(s);
    bump((x) => x + 1);
    await apply(s.undo);
  };
  const redo = async () => {
    const s = history.current.future.pop();
    if (!s) return;
    history.current.past.push(s);
    bump((x) => x + 1);
    await apply(s.redo);
  };
  const before = (n: MindNode, keys: (keyof NodePatch)[]): NodePatch =>
    Object.fromEntries(keys.map((k) => [k, (n as unknown as Record<string, unknown>)[k] ?? null])) as NodePatch;

  // ---------- actions ----------
  const startEdit = (id: string, text?: string) => {
    const n = byId.get(id);
    if (!n) return;
    setPalette(false);
    setSelected(id);
    setEditing({ id, text: text ?? n.text, selectAll: text == null });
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
    setPalette(false);
    setSelected(id);
    setEditing({ id, text: "", selectAll: false });
  };
  const settled = async (id: string) => {
    await writes.current.get(id)?.catch(() => undefined);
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

  const remove = async (id: string) => {
    if (id === layout.rootId) return;
    const pid = parentOf.get(id) ?? null;
    const sibs = pid ? (kids.get(pid) ?? []) : [];
    const i = sibs.findIndex((x) => x.id === id);
    const next = sibs[i + 1]?.id ?? sibs[i - 1]?.id ?? pid;
    const ids = subtreeIds(nodes, id);
    const now = Date.now();
    await run({ undo: ids.map((x) => ({ id: x, fields: { deletedAt: null } })), redo: ids.map((x) => ({ id: x, fields: { deletedAt: now } })) });
    setSelected(next);
  };

  const setColor = async (id: string, color: MindColor | null) => {
    const n = byId.get(id);
    if (!n || n.color === color) return;
    await run({ undo: [{ id, fields: { color: n.color } }], redo: [{ id, fields: { color } }] });
  };

  const toggleCollapse = async (id: string) => {
    const n = byId.get(id);
    if (!n || !(kids.get(id)?.length)) return;
    await run({ undo: [{ id, fields: { collapsed: n.collapsed } }], redo: [{ id, fields: { collapsed: !n.collapsed } }] });
    if (!n.collapsed && selected && selected !== id && subtreeIds(nodes, id).includes(selected)) setSelected(id);
  };

  const move = async (id: string, fields: Pick<NodePatch, "parentId" | "order" | "side">) => {
    const n = byId.get(id);
    if (!n) return;
    await run({ undo: [{ id, fields: before(n, ["parentId", "order", "side"]) }], redo: [{ id, fields }] });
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
    const text = (editRef.current?.innerText ?? liveText.current).replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_NODE_TEXT);
    setEditing(null);
    canvasRef.current?.focus({ preventScroll: true });
    const isFresh = fresh.current === id;
    if (isFresh) fresh.current = null;
    if (isFresh && !text) {
      // an empty new node is dropped again, together with its "create" history step
      const last = history.current.past[history.current.past.length - 1];
      if (last?.redo[0]?.id === id) history.current.past.pop();
      bump((x) => x + 1);
      setGhosts((gs) => gs.filter((g) => g.id !== id));
      setSelected(parentOf.get(id) ?? layout.rootId);
      void settled(id).then(() => patchNode(id, { deletedAt: Date.now() }));
      return;
    }
    if (isFresh) {
      // part of creating it: one undo removes the node
      setGhosts((gs) => gs.map((g) => (g.id === id ? { ...g, text } : g)));
      void settled(id).then(() => patchNode(id, { text }));
    } else {
      const n = byId.get(id);
      if (n && text && n.text !== text) void run({ undo: [{ id, fields: { text: n.text } }], redo: [{ id, fields: { text } }] });
    }
    if (then === "child") void addChild(id);
    if (then === "sibling") void addSibling(id);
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
    const sel = selected && byId.has(selected) ? selected : null;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      void (e.shiftKey ? redo() : undo());
      return;
    }
    if (mod && e.key.toLowerCase() === "y") return e.preventDefault(), void redo();
    if (mod && (e.key === "=" || e.key === "+")) return e.preventDefault(), zoomAt(1.2);
    if (mod && e.key === "-") return e.preventDefault(), zoomAt(1 / 1.2);
    if ((mod && e.key === "0") || (e.shiftKey && e.code === "Digit1")) return e.preventDefault(), fit();
    if (mod || e.altKey) return;
    switch (e.key) {
      case "Tab":
        e.preventDefault();
        void addChild(sel ?? layout.rootId!);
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
      case " ":
        if (sel) (e.preventDefault(), void toggleCollapse(sel));
        return;
      case "Escape":
        setSelected(null);
        setPalette(false);
        setMenu(null);
        return;
      case "ArrowLeft": case "ArrowRight": case "ArrowUp": case "ArrowDown":
        e.preventDefault();
        navigate(e.key.slice(5).toLowerCase() as "left");
        return;
    }
    // typing starts editing the selected node with that character (like a spreadsheet cell)
    if (sel && e.key.length === 1 && !e.nativeEvent.isComposing) {
      e.preventDefault();
      startEdit(sel, e.key);
    }
  };

  // ---------- pointer: pan, pinch, select, drag to move ----------
  const gesture = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    pan?: { sx: number; sy: number; vx: number; vy: number; moved: boolean };
    pinch?: { d: number; mx: number; my: number; v: View };
    node?: { id: string; sx: number; sy: number; moved: boolean; wasSelected: boolean };
    lastTap?: { id: string; at: number };
  }>({ pointers: new Map() });

  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toMap = (x: number, y: number) => {
    const v = viewRef.current;
    return { x: (x - v.x) / v.k, y: (y - v.y) / v.k };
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
      const side: Side = x < 0 ? "left" : "right";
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
    if (drop.kind === "side") return move(id, { parentId: layout.rootId, order: drop.order, side: drop.side });
    const target = drop.target;
    if (drop.kind === "child") {
      if (!canReparent(nodes, id, target)) return;
      const list = (kids.get(target) ?? []).filter((n) => n.id !== id);
      if (byId.get(target)?.collapsed) await patchNode(target, { collapsed: false });
      return move(id, { parentId: target, order: orderBetween(list[list.length - 1]?.order, undefined), side: null });
    }
    const pid = parentOf.get(target);
    if (!pid || !canReparent(nodes, id, pid)) return;
    const list = (kids.get(pid) ?? []).filter((n) => n.id !== id);
    const i = list.findIndex((n) => n.id === target);
    const order = drop.kind === "before" ? orderBetween(list[i - 1]?.order, list[i]!.order) : orderBetween(list[i]!.order, list[i + 1]?.order);
    const side = pid === layout.rootId ? sideOf(layout, target) : null;
    return move(id, { parentId: pid, order, side });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as Element;
    if (target.closest(".mm-editing, .mm-ui")) return;
    if (editing) finishEdit();
    setPalette(false);
    setMenu(null);
    const toggle = target.closest<HTMLElement>("[data-toggle]");
    if (toggle) {
      void toggleCollapse(toggle.dataset.toggle!);
      return;
    }
    if (e.button !== 0 && e.pointerType === "mouse") return;
    canvasRef.current!.focus({ preventScroll: true });
    canvasRef.current!.setPointerCapture(e.pointerId);
    const g = gesture.current;
    const p = local(e);
    g.pointers.set(e.pointerId, p);
    if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
      g.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, v: viewRef.current };
      g.pan = undefined;
      g.node = undefined;
      setDrag(null);
      return;
    }
    const nodeEl = target.closest<HTMLElement>("[data-node]");
    if (nodeEl) {
      const id = nodeEl.dataset.node!;
      g.node = { id, sx: p.x, sy: p.y, moved: false, wasSelected: selected === id };
      setSelected(id);
    } else {
      g.pan = { sx: p.x, sy: p.y, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    const p = local(e);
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
    if (g.pan) {
      if (Math.hypot(p.x - g.pan.sx, p.y - g.pan.sy) > 3) g.pan.moved = true;
      setView((v) => ({ ...v, x: g.pan!.vx + p.x - g.pan!.sx, y: g.pan!.vy + p.y - g.pan!.sy }));
    } else if (g.node) {
      if (!g.node.moved && Math.hypot(p.x - g.node.sx, p.y - g.node.sy) < 6) return;
      if (g.node.id === layout.rootId) {
        // dragging the root pans the whole map
        g.pan = { sx: g.node.sx, sy: g.node.sy, vx: viewRef.current.x, vy: viewRef.current.y, moved: true };
        g.node = undefined;
        return;
      }
      g.node.moved = true;
      setDrag({ id: g.node.id, x: p.x, y: p.y, drop: dropAt(g.node.id, p.x, p.y) });
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.pointers.has(e.pointerId)) return;
    g.pointers.delete(e.pointerId);
    if (g.pinch) {
      if (g.pointers.size < 2) g.pinch = undefined;
      return;
    }
    if (g.node) {
      const n = g.node;
      g.node = undefined;
      if (n.moved) {
        const d = drag;
        setDrag(null);
        if (d && e.type === "pointerup") void doDrop(n.id, dropAt(n.id, local(e).x, local(e).y));
      } else {
        const now = Date.now();
        const dbl = g.lastTap && g.lastTap.id === n.id && now - g.lastTap.at < 350;
        g.lastTap = { id: n.id, at: now };
        if (n.wasSelected || dbl) startEdit(n.id);
      }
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

  // a node that disappeared (deleted here or on another device) cannot stay selected
  useEffect(() => {
    if (selected && !byId.has(selected)) setSelected(null);
    if (editing && !byId.has(editing.id)) setEditing(null);
  }, [byId, selected, editing]);

  const exportMd = () => {
    download(`${(title || "mind-map").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "mind-map"}.md`, "text/markdown", mindMapToMarkdown(nodes));
    setMenu(null);
  };
  const copyOutline = async () => {
    try {
      await navigator.clipboard.writeText(mindMapToMarkdown(nodes));
      setToast(t("mm.copied"));
    } catch {
      setToast(t("mm.copyFailed"));
    }
    setMenu(null);
  };

  // ---------- render ----------
  const sel = selected ? byId.get(selected) : undefined;
  const selPlaced = selected ? layout.placed.get(selected) : undefined;
  const dragged = drag ? new Set(subtreeIds(nodes, drag.id)) : null;
  const hasKids = (id: string) => (kids.get(id)?.length ?? 0) > 0;

  return (
    <div className="mm-editor">
      <div
        ref={canvasRef}
        className={`mm-canvas${drag ? " dragging" : ""}`}
        tabIndex={0}
        aria-label={t("mm.canvas")}
        onKeyDown={onKey}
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
                <path
                  key={ed.to}
                  d={edgePath(a, b)}
                  stroke={MIND_HEX[ed.color]}
                  strokeWidth={a.depth === 0 ? 3 : 2}
                  className={dragged?.has(ed.to) ? "ghosted" : undefined}
                />
              );
            })}
          </svg>
          {nodes.map((n) => {
            const p = layout.placed.get(n.id);
            if (!p) return null;
            const isEditing = editing?.id === n.id;
            const drop = drag?.drop && "target" in drag.drop && drag.drop.target === n.id ? drag.drop.kind : null;
            const cls = [
              "mm-node",
              p.depth === 0 ? "root" : p.depth === 1 ? "main" : "leaf",
              selected === n.id ? "selected" : "",
              isEditing ? "mm-editing" : "",
              dragged?.has(n.id) ? "ghosted" : "",
              drop ? `drop-${drop}` : "",
              !sizes.has(n.id) ? "unmeasured" : "",
            ].filter(Boolean).join(" ");
            return (
              <div
                key={n.id}
                data-node={n.id}
                ref={(el) => {
                  if (el) nodeEls.current.set(n.id, el);
                  else nodeEls.current.delete(n.id);
                }}
                className={cls}
                style={{ left: p.x - p.w / 2, top: p.y - p.h / 2, ["--c" as string]: MIND_HEX[p.color] }}
              >
                {isEditing ? (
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
                    data-placeholder={t("mm.placeholder")}
                  />
                ) : (
                  <div className="mm-text">{n.text || <span className="mm-empty">{t("mm.untitled")}</span>}</div>
                )}
                {hasKids(n.id) && (n.collapsed || selected === n.id) && (
                  <button
                    type="button"
                    className={`mm-toggle ${p.dir === -1 ? "left" : "right"}${n.collapsed ? " closed" : ""}`}
                    data-toggle={n.id}
                    aria-label={n.collapsed ? t("mm.expand") : t("mm.collapse")}
                  >
                    {n.collapsed ? p.childCount : "–"}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {drag && (
          <div className="mm-ghost" style={{ left: drag.x, top: drag.y }}>
            {byId.get(drag.id)?.text || t("mm.untitled")}
          </div>
        )}
      </div>

      <header className="mm-ui mm-top">
        <Link to="/maps" className="mm-icon" aria-label={t("mm.back")}><Icon name="chevronLeft" /></Link>
        <div className="mm-title" title={title}>{title || t("mm.untitled")}</div>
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
              {(["tab", "enter", "type", "f2", "space", "del", "arrows", "drag", "undo", "zoom", "fit"] as const).map((k) => (
                <div key={k} className="mm-help-row"><kbd>{t(`mm.keys.${k}.k`)}</kbd><span>{t(`mm.keys.${k}.d`)}</span></div>
              ))}
            </div>
          )}
        </div>
      </header>

      {sel && selPlaced && !editing && !drag && (
        <div className="mm-ui mm-bar" role="toolbar" aria-label={t("mm.nodeTools")}>
          <button className="mm-tool" onClick={() => void addChild(sel.id)} title={`${t("mm.addChild")} (Tab)`}><Icon name="addChild" /><span>{t("mm.addChild")}</span></button>
          {sel.parentId != null && (
            <button className="mm-tool" onClick={() => void addSibling(sel.id)} title={`${t("mm.addSibling")} (Enter)`}><Icon name="addSibling" /><span>{t("mm.addSibling")}</span></button>
          )}
          <button className="mm-tool" onClick={() => startEdit(sel.id)} title={`${t("mm.edit")} (F2)`}><Icon name="edit" /><span>{t("mm.edit")}</span></button>
          <div className="mm-menu-wrap">
            <button className="mm-tool" onClick={() => setPalette(!palette)} aria-expanded={palette} title={t("mm.color")}>
              <span className="mm-swatch" style={{ background: MIND_HEX[selPlaced.color] }} /><span>{t("mm.color")}</span>
            </button>
            {palette && (
              <div className="mm-menu mm-palette">
                {selPlaced.depth >= 2 && <button className={`mm-dot auto${sel.color == null ? " on" : ""}`} onClick={() => { void setColor(sel.id, null); setPalette(false); }} title={t("mm.autoColor")} aria-label={t("mm.autoColor")}>A</button>}
                {MIND_COLORS.map((c) => (
                  <button key={c} className={`mm-dot${sel.color === c ? " on" : ""}`} style={{ background: MIND_HEX[c] }} aria-label={c} onClick={() => { void setColor(sel.id, c); setPalette(false); }} />
                ))}
              </div>
            )}
          </div>
          {hasKids(sel.id) && (
            <button className="mm-tool" onClick={() => void toggleCollapse(sel.id)} title={`${sel.collapsed ? t("mm.expand") : t("mm.collapse")} (Space)`}>
              <Icon name={sel.collapsed ? "expand" : "collapse"} /><span>{sel.collapsed ? t("mm.expand") : t("mm.collapse")}</span>
            </button>
          )}
          {sel.parentId != null && (
            <button className="mm-tool danger" onClick={() => void remove(sel.id)} title={`${t("mm.delete")} (Del)`}><Icon name="trash" /><span>{t("mm.delete")}</span></button>
          )}
        </div>
      )}

      {!sel && !editing && nodes.length <= 1 && <div className="mm-ui mm-hint">{t("mm.hint")}</div>}
      {toast && <div className="mm-ui mm-toast" role="status">{toast}</div>}
    </div>
  );
}

/** Small static preview of a map for the list (estimated node sizes, no measuring). */
export function MindMapPreview({ nodes }: { nodes: MindNode[] }) {
  const lay = useMemo(() => {
    const sizes = new Map(nodes.map((n) => [n.id, { w: Math.min(220, 28 + n.text.length * 7.2), h: n.parentId == null ? 44 : 30 }]));
    return layoutMindMap(nodes, sizes);
  }, [nodes]);
  const root = findRoot(nodes);
  if (!root) return <div className="mm-preview empty" />;
  const { minX, minY, maxX, maxY } = lay.bounds;
  const pad = 20;
  return (
    <svg className="mm-preview" viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {lay.edges.map((e) => {
        const a = lay.placed.get(e.from), b = lay.placed.get(e.to);
        return a && b ? <path key={e.to} d={edgePath(a, b)} stroke={MIND_HEX[e.color]} strokeWidth={a.depth === 0 ? 5 : 3.5} fill="none" opacity={0.85} /> : null;
      })}
      {[...lay.placed.values()].map((p) => (
        <rect key={p.id} x={p.x - p.w / 2} y={p.y - p.h / 2} width={p.w} height={p.h} rx={p.h / 2}
          fill={p.depth === 0 ? "#f97316" : p.depth === 1 ? `${MIND_HEX[p.color]}33` : "rgba(148,163,184,0.12)"}
          stroke={p.depth === 0 ? "none" : MIND_HEX[p.color]} strokeOpacity={p.depth === 1 ? 0.9 : 0.4} strokeWidth={2.5} />
      ))}
    </svg>
  );
}
